import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { startTestApp, type TestApp } from "../support/app.js";

let t: TestApp;
beforeAll(async () => { t = await startTestApp(); });
afterAll(async () => { await t?.close(); });

async function setup(listNames = ["To do", "Done"]) {
  const owner = await t.signedUp("Owner");
  const member = await t.signedUp("Member");
  const board = (await owner.post("/api/boards", { name: "Work" })).body;
  await owner.post(`/api/boards/${board.id}/members`, { email: member.user.email });
  const lists: any[] = [];
  for (const name of listNames) lists.push((await owner.post(`/api/boards/${board.id}/lists`, { name })).body);
  const card = async (list: number, title: string, more: object = {}) =>
    (await owner.post(`/api/lists/${lists[list].id}/cards`, { title, ...more })).body;
  /** The board as `[list name, [card titles]]`, after checking that positions count from 0. */
  const layout = async () => {
    const detail = (await owner.get(`/api/boards/${board.id}`)).body;
    expect(detail.lists.map((l: any) => l.position)).toEqual(detail.lists.map((_: any, i: number) => i));
    for (const list of detail.lists) {
      expect(list.cards.map((c: any) => c.position)).toEqual(list.cards.map((_: any, i: number) => i));
    }
    return detail.lists.map((l: any) => [l.name, l.cards.map((c: any) => c.title)]);
  };
  return { owner, member, board, lists, card, layout };
}

describe("lists", () => {
  test("a new list is placed last", async () => {
    const { lists, layout } = await setup(["A", "B", "C"]);
    expect(lists.map((l) => l.position)).toEqual([0, 1, 2]);
    expect(lists[0]).toEqual({ id: expect.any(Number), name: "A", position: 0 });
    expect(await layout()).toEqual([["A", []], ["B", []], ["C", []]]);
  });

  test("every member can rename and move a list", async () => {
    const { member, lists, layout } = await setup(["A", "B", "C"]);
    const res = await member.patch(`/api/lists/${lists[2].id}`, { name: "Z", position: 0 });
    expect(res.body).toEqual({ id: lists[2].id, name: "Z", position: 0 });
    expect(await layout()).toEqual([["Z", []], ["A", []], ["B", []]]);
    await member.patch(`/api/lists/${lists[2].id}`, { position: 99 });
    expect(await layout()).toEqual([["A", []], ["B", []], ["Z", []]]);
  });

  test("deleting a list deletes its cards and closes the gap", async () => {
    const { member, lists, card, layout } = await setup(["A", "B", "C"]);
    const gone = await card(1, "gone");
    expect((await member.delete(`/api/lists/${lists[1].id}`)).status).toBe(204);
    expect(await layout()).toEqual([["A", []], ["C", []]]);
    expect((await member.patch(`/api/cards/${gone.id}`, { title: "x" })).status).toBe(404);
  });

  test.each([{}, { name: "" }, { name: "x".repeat(101) }, { position: -1 }, { position: 1.5 }, { position: "0" }])(
    "refuses the change %j", async (change) => {
      const { owner, lists } = await setup(["A"]);
      expect((await owner.patch(`/api/lists/${lists[0].id}`, change)).status).toBe(400);
    });
});

describe("cards", () => {
  test("a new card is placed last, with empty fields", async () => {
    const { lists, card } = await setup();
    expect((await card(0, "first")).position).toBe(0);
    expect(await card(0, " second ")).toEqual({
      id: expect.any(Number), listId: lists[0].id, title: "second",
      description: "", dueDate: null, assigneeId: null, position: 1,
    });
  });

  test("a save changes only the fields it sends", async () => {
    const { owner, member, card } = await setup();
    const { id } = await card(0, "t", { description: "old", dueDate: "2027-03-01" });
    await owner.patch(`/api/cards/${id}`, { title: "new title" });
    const res = await member.patch(`/api/cards/${id}`, { assigneeId: member.user.id });
    expect(res.body).toMatchObject({
      title: "new title", description: "old", dueDate: "2027-03-01", assigneeId: member.user.id,
    });
    expect((await member.patch(`/api/cards/${id}`, { dueDate: null, assigneeId: null })).body)
      .toMatchObject({ dueDate: null, assigneeId: null });
  });

  test("saves of different fields at the same moment both survive", async () => {
    const { owner, member, card } = await setup();
    const { id } = await card(0, "t");
    await Promise.all([
      owner.patch(`/api/cards/${id}`, { title: "from owner" }),
      member.patch(`/api/cards/${id}`, { description: "from member" }),
    ]);
    expect((await owner.patch(`/api/cards/${id}`, { dueDate: "2028-02-29" })).body)
      .toMatchObject({ title: "from owner", description: "from member" });
  });

  test.each([
    {}, { title: " " }, { title: "x".repeat(201) }, { description: "x".repeat(10_001) }, { description: null },
    { dueDate: "2027-02-30" }, { dueDate: "tomorrow" }, { dueDate: "0000-01-01" }, { assigneeId: "1" },
  ])("refuses the save %#", async (change) => {
    const { owner, card } = await setup();
    const { id } = await card(0, "t");
    expect((await owner.patch(`/api/cards/${id}`, change)).status).toBe(400);
  });

  test("accepts the longest title and description", async () => {
    const { owner, card } = await setup();
    const { id } = await card(0, "x".repeat(200));
    expect((await owner.patch(`/api/cards/${id}`, { description: "🙂".repeat(10_000) })).status).toBe(200);
  });

  test("a card can only be assigned to a member of its board", async () => {
    const { owner, lists, card } = await setup();
    const stranger = await t.signedUp("Stranger");
    const { id } = await card(0, "t");
    expect((await owner.patch(`/api/cards/${id}`, { assigneeId: stranger.user.id })).status).toBe(400);
    expect((await owner.post(`/api/lists/${lists[0].id}/cards`, { title: "x", assigneeId: stranger.user.id })).status)
      .toBe(400);
  });

  test.each(["is removed", "leaves"])("a member who %s is unassigned from that board only", async (how) => {
    const one = await setup();
    const { owner, member, board } = one;
    const other = (await owner.post("/api/boards", { name: "Other" })).body;
    await owner.post(`/api/boards/${other.id}/members`, { email: member.user.email });
    const list = (await owner.post(`/api/boards/${other.id}/lists`, { name: "L" })).body;
    await owner.post(`/api/lists/${list.id}/cards`, { title: "kept", assigneeId: member.user.id });
    await one.card(0, "freed", { assigneeId: member.user.id });
    const who = how === "leaves" ? member : owner;
    await who.delete(`/api/boards/${board.id}/members/${member.user.id}`);
    expect((await owner.get(`/api/boards/${board.id}`)).body.lists[0].cards[0].assigneeId).toBeNull();
    expect((await owner.get(`/api/boards/${other.id}`)).body.lists[0].cards[0].assigneeId).toBe(member.user.id);
  });

  test("moves within a list, to another list, and past the end", async () => {
    const { member, lists, card, layout } = await setup();
    const a = await card(0, "a");
    await card(0, "b");
    const c = await card(0, "c");
    await card(1, "d");
    const move = (id: number, list: number, position: number) =>
      member.post(`/api/cards/${id}/move`, { listId: lists[list].id, position });
    expect((await move(c.id, 0, 0)).body).toMatchObject({ id: c.id, listId: lists[0].id, position: 0 });
    expect(await layout()).toEqual([["To do", ["c", "a", "b"]], ["Done", ["d"]]]);
    await move(a.id, 1, 0);
    expect(await layout()).toEqual([["To do", ["c", "b"]], ["Done", ["a", "d"]]]);
    expect((await move(c.id, 1, 500)).body.position).toBe(2);
    expect(await layout()).toEqual([["To do", ["b"]], ["Done", ["a", "d", "c"]]]);
  });

  test("a card cannot move to a list on another board", async () => {
    const { owner, card } = await setup();
    const elsewhere = await setup();
    const { id } = await card(0, "a");
    const other = (await owner.post("/api/boards", { name: "Mine" })).body;
    const mine = (await owner.post(`/api/boards/${other.id}/lists`, { name: "L" })).body;
    const move = (listId: number) => owner.post(`/api/cards/${id}/move`, { listId, position: 0 });
    expect((await move(mine.id)).status).toBe(400);
    // A list the user may not see looks like one that does not exist.
    expect((await move(elsewhere.lists[0].id)).status).toBe(404);
    expect((await move(999_999)).status).toBe(404);
  });

  test("positions stay unbroken when people move and delete at the same moment", async () => {
    const { owner, member, lists, card, layout } = await setup(["A", "B", "C"]);
    const cards: any[] = [];
    for (let i = 0; i < 9; i++) cards.push(await card(i % 3, `c${i}`));
    const replies = await Promise.all([
      ...cards.slice(0, 7).map((c, i) =>
        (i % 2 ? owner : member).post(`/api/cards/${c.id}/move`, { listId: lists[(i + 1) % 3].id, position: i % 2 })),
      owner.delete(`/api/cards/${cards[7].id}`),
      member.patch(`/api/lists/${lists[0].id}`, { position: 2 }),
      owner.post(`/api/lists/${lists[1].id}/cards`, { title: "new" }),
    ]);
    expect(replies.map((r) => r.status)).toEqual([200, 200, 200, 200, 200, 200, 200, 204, 200, 201]);
    const titles = (await layout()).flatMap(([, titles]: any) => titles);
    expect(titles.sort()).toEqual(["c0", "c1", "c2", "c3", "c4", "c5", "c6", "c8", "new"]);
  });

  test("deleting a card closes the gap", async () => {
    const { member, card, layout } = await setup(["A"]);
    await card(0, "a");
    const b = await card(0, "b");
    await card(0, "c");
    expect((await member.delete(`/api/cards/${b.id}`)).status).toBe(204);
    expect((await member.delete(`/api/cards/${b.id}`)).status).toBe(404);
    expect(await layout()).toEqual([["A", ["a", "c"]]]);
  });
});

describe("access to lists and cards", () => {
  test("non-members get not found, strangers without a login 401", async () => {
    const { lists, board, card } = await setup();
    const { id } = await card(0, "secret");
    const outsider = await t.signedUp("Outsider");
    const attempts = (who: typeof outsider | ReturnType<TestApp["client"]>) => Promise.all([
      who.post(`/api/boards/${board.id}/lists`, { name: "x" }),
      who.patch(`/api/lists/${lists[0].id}`, { name: "x" }),
      who.delete(`/api/lists/${lists[0].id}`),
      who.post(`/api/lists/${lists[0].id}/cards`, { title: "x" }),
      who.patch(`/api/cards/${id}`, { title: "x" }),
      who.post(`/api/cards/${id}/move`, { listId: lists[1].id, position: 0 }),
      who.delete(`/api/cards/${id}`),
    ]);
    expect((await attempts(outsider)).map((r) => r.status)).toEqual(Array(7).fill(404));
    expect((await attempts(t.client())).map((r) => r.status)).toEqual(Array(7).fill(401));
  });
});
