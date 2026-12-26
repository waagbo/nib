import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client, ownedBoard, signedUp, testServer } from "./support.js";

let server: Awaited<ReturnType<typeof testServer>>;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.close());

/** A Board with two Lists, the first holding Cards A, B and C and the second D and E. */
async function twoLists() {
  const made = await ownedBoard(server);
  const add = async (name: string, titles: string[]) => {
    const { body: list } = await made.browser.post(`${made.path}/lists`, { name });
    const cards: Record<string, string> = {};
    for (const title of titles) {
      const { body } = await made.browser.post(`/api/lists/${list.id}/cards`, { title });
      cards[title] = `/api/cards/${body.id}`;
    }
    return { id: list.id as number, cards };
  };
  const todo = await add("To do", ["A", "B", "C"]);
  const doing = await add("Doing", ["D", "E"]);
  return { ...made, todo, doing, card: { ...todo.cards, ...doing.cards } as Record<string, string> };
}

/** Each List's Cards as the Board shows them, as "position title". */
const order = async (browser: Client, path: string) =>
  (await browser.get(path)).body.lists.map((list: { cards: { title: string; position: number }[] }) =>
    list.cards.map((card) => `${card.position} ${card.title}`).join(", "),
  );

describe("moving a Card", () => {
  it("within its List answers 200 with the Card, and the others make room", async () => {
    const { browser, path, todo, card } = await twoLists();
    const answer = await browser.post(`${card.A}/move`, { listId: todo.id, position: 2 });
    expect(answer).toMatchObject({ status: 200, body: { title: "A", listId: todo.id, position: 2 } });
    expect(await order(browser, path)).toEqual(["0 B, 1 C, 2 A", "0 D, 1 E"]);
    await browser.post(`${card.A}/move`, { listId: todo.id, position: 0 });
    expect(await order(browser, path)).toEqual(["0 A, 1 B, 2 C", "0 D, 1 E"]);
  });

  it("to another List, including an empty one, keeps both Lists contiguous", async () => {
    const { browser, path, doing, card } = await twoLists();
    const { body: done } = await browser.post(`${path}/lists`, { name: "Done" });
    const moved = await browser.post(`${card.B}/move`, { listId: doing.id, position: 1 });
    expect(moved.body).toMatchObject({ listId: doing.id, position: 1 });
    expect(await order(browser, path)).toEqual(["0 A, 1 C", "0 D, 1 B, 2 E", ""]);
    await browser.post(`${card.D}/move`, { listId: done.id, position: 0 });
    expect(await order(browser, path)).toEqual(["0 A, 1 C", "0 B, 1 E", "0 D"]);
  });

  it("to a position past the end puts it last", async () => {
    const { browser, path, todo, doing, card } = await twoLists();
    const same = await browser.post(`${card.A}/move`, { listId: todo.id, position: 3 });
    expect(same.body.position).toBe(2);
    const other = await browser.post(`${card.B}/move`, { listId: doing.id, position: 1e20 });
    expect(other.body.position).toBe(2);
    expect(await order(browser, path)).toEqual(["0 C, 1 A", "0 D, 1 E, 2 B"]);
  });
});

const cardGone = { status: 404, body: { error: "That card is no longer available" } };
const listGone = { status: 404, body: { error: "That list is no longer available" } };
const unchanged = ["0 A, 1 B, 2 C", "0 D, 1 E"];

describe("a move that can't be made", () => {
  it("answers 400 for a missing or invalid List or position, and changes nothing", async () => {
    const { browser, path, todo, card } = await twoLists();
    for (const body of [
      undefined,
      {},
      { listId: todo.id },
      { position: 0 },
      { listId: todo.id, position: -1 },
      { listId: todo.id, position: 1.5 },
      { listId: todo.id, position: "1" },
      { listId: String(todo.id), position: 0 },
      { listId: 0, position: 0 },
      { listId: 1.5, position: 0 },
      { listId: 2 ** 31, position: 0 },
      { listId: null, position: 0 },
    ]) {
      expect(await browser.post(`${card.A}/move`, body)).toMatchObject({ status: 400, body: { error: expect.any(String) } });
    }
    expect(await order(browser, path)).toEqual(unchanged);
  });

  it("answers 400 for a List on another Board, even one of the same Member", async () => {
    const { browser, path, card } = await twoLists();
    const { body: other } = await browser.post("/api/boards", { name: "Other" });
    const { body: list } = await browser.post(`/api/boards/${other.id}/lists`, { name: "Elsewhere" });
    expect(await browser.post(`${card.A}/move`, { listId: list.id, position: 0 })).toMatchObject({
      status: 400,
      body: { error: "A card can only move to a list on its own board" },
    });
    expect(await order(browser, path)).toEqual(unchanged);
    expect(await order(browser, `/api/boards/${other.id}`)).toEqual([""]);
  });

  it("answers 404 for a Card or List that no longer exists", async () => {
    const { browser, path, todo, doing, card } = await twoLists();
    await browser.delete(`/api/lists/${doing.id}`);
    expect(await browser.post(`${card.A}/move`, { listId: doing.id, position: 0 })).toMatchObject(listGone);
    expect(await order(browser, path)).toEqual(["0 A, 1 B, 2 C"]);
    await browser.delete(card.A!);
    expect(await browser.post(`${card.A}/move`, { listId: todo.id, position: 0 })).toMatchObject(cardGone);
  });

  it("answers 404 to a non-Member and 401 without a session, and changes nothing", async () => {
    const { browser: owner, path, todo, card } = await twoLists();
    const { browser } = await signedUp(server);
    expect(await browser.post(`${card.A}/move`, { listId: todo.id, position: 2 })).toMatchObject(cardGone);
    expect(await browser.post(`${card.A}/move`, {})).toMatchObject(cardGone);
    expect((await server.client().post(`${card.A}/move`, {})).status).toBe(401);
    expect(await order(owner, path)).toEqual(unchanged);
  });
});

describe("simultaneous moves", () => {
  it("all succeed and leave positions contiguous in both Lists", async () => {
    const { browser, path, todo, doing, card } = await twoLists();
    for (let round = 0; round < 5; round++) {
      const answers = await Promise.all(
        ["A", "B", "C", "D", "E"].map((title, index) =>
          browser.post(`${card[title]}/move`, { listId: (index + round) % 2 ? todo.id : doing.id, position: round % 3 }),
        ),
      );
      expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200, 200, 200]);
      const lists: string[] = await order(browser, path);
      for (const list of lists) {
        const positions = list.split(", ").filter(Boolean).map((entry) => Number(entry.split(" ")[0]));
        expect(positions).toEqual(positions.map((_, place) => place));
      }
      expect(lists.join(", ").match(/[A-E]/g)?.sort()).toEqual(["A", "B", "C", "D", "E"]);
    }
  });

  it("of one Card all succeed, and the last move wins", async () => {
    const { browser, path, todo, doing, card } = await twoLists();
    const answers = await Promise.all(
      [0, 1, 2, 3, 4, 5].map((n) => browser.post(`${card.A}/move`, { listId: n % 2 ? todo.id : doing.id, position: n % 3 })),
    );
    expect(answers.map((answer) => answer.status)).toEqual([200, 200, 200, 200, 200, 200]);
    await browser.post(`${card.A}/move`, { listId: doing.id, position: 1 });
    expect(await order(browser, path)).toEqual(["0 B, 1 C", "0 D, 1 A, 2 E"]);
  });
});
