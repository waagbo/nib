import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createBoard, signUp, start, visitor, type TestServer } from "./server.js";

let server: TestServer;
beforeAll(async () => {
  server = await start();
});
afterAll(() => server.close());

const error = { error: expect.any(String) };

/** A new Board with its Owner, Ada, and one other Member, Bob. */
async function sharedBoard() {
  const { user: owner, body: ada, board, path } = await createBoard(server);
  const { user: member, body: bob } = await signUp(server, "Bob");
  await owner.request("POST", `${path}/members`, { email: bob.email });
  return { owner, ada, member, bob, board, path, members: `${path}/members` };
}

describe("inviting a User", () => {
  it("makes them a Member at once, by their email in any letter case", async () => {
    const { user: owner, body: ada, board, path } = await createBoard(server);
    const { user: member, body: bob } = await signUp(server, "Bob");

    const invited = await owner.request("POST", `${path}/members`, { email: ` ${bob.email.toUpperCase()} ` });

    expect(invited).toMatchObject({ status: 201, body: bob });
    expect(invited.body).toEqual(bob);
    expect((await member.request("GET", "/api/boards")).body).toEqual([board]);
    expect((await member.request("GET", path)).body).toEqual({ ...board, members: [ada, bob], lists: [] });
  });
});

describe("an Invite that cannot be made", () => {
  it("answers 404 when nobody has signed up with the email", async () => {
    const { owner, members } = await sharedBoard();

    expect(await owner.request("POST", members, { email: "nobody@example.com" })).toMatchObject({ status: 404, body: error });
  });

  it("answers 409 when the User is already a Member, the Owner included", async () => {
    const { owner, ada, bob, path, members } = await sharedBoard();

    expect(await owner.request("POST", members, { email: bob.email })).toMatchObject({ status: 409, body: error });
    expect(await owner.request("POST", members, { email: ada.email })).toMatchObject({ status: 409, body: error });
    expect((await owner.request("GET", path)).body.members).toEqual([ada, bob]);
  });

  it.each([
    ["no email", {}],
    ["a blank email", { email: "  " }],
    ["an email that is not text", { email: 7 }],
  ])("answers 400 to %s", async (_, body) => {
    const { owner, members } = await sharedBoard();

    expect(await owner.request("POST", members, body)).toMatchObject({ status: 400, body: error });
  });
});

describe("removing a Member", () => {
  it("takes the Board away from them", async () => {
    const { owner, ada, member, bob, path, members } = await sharedBoard();

    expect((await owner.request("DELETE", `${members}/${bob.id}`)).status).toBe(204);

    expect((await member.request("GET", "/api/boards")).body).toEqual([]);
    expect((await member.request("GET", path)).status).toBe(404);
    expect((await owner.request("GET", path)).body.members).toEqual([ada]);
  });

  it("can be undone by inviting them again", async () => {
    const { owner, member, bob, path, members } = await sharedBoard();
    await owner.request("DELETE", `${members}/${bob.id}`);

    expect((await owner.request("POST", members, { email: bob.email })).status).toBe(201);
    expect((await member.request("GET", path)).status).toBe(200);
  });

  it("answers 404 for someone who is not a Member", async () => {
    const { owner, ada, bob, path, members } = await sharedBoard();
    const { body: eve } = await signUp(server, "Eve");

    for (const id of [eve.id, "999999999", "99999999999999999999", "abc"]) {
      expect(await owner.request("DELETE", `${members}/${id}`)).toMatchObject({ status: 404, body: error });
    }
    expect((await owner.request("GET", path)).body.members).toEqual([ada, bob]);
  });

  it("answers 400 to the Owner removing themselves", async () => {
    const { owner, ada, bob, path, members } = await sharedBoard();

    expect(await owner.request("DELETE", `${members}/${ada.id}`)).toMatchObject({ status: 400, body: error });
    expect((await owner.request("GET", path)).body.members).toEqual([ada, bob]);
  });
});

describe("leaving a Board", () => {
  it("is open to a Member, who then no longer sees it", async () => {
    const { owner, ada, member, bob, path, members } = await sharedBoard();

    expect((await member.request("DELETE", `${members}/${bob.id}`)).status).toBe(204);

    expect((await member.request("GET", "/api/boards")).body).toEqual([]);
    expect((await member.request("GET", path)).status).toBe(404);
    expect((await owner.request("GET", path)).body.members).toEqual([ada]);
  });
});

describe("a Member who is not the Owner", () => {
  it("can see and rename the Board", async () => {
    const { owner, member, board, path } = await sharedBoard();

    expect((await member.request("GET", path)).status).toBe(200);
    expect((await member.request("PATCH", path, { name: "Relaunch" })).status).toBe(200);
    expect((await owner.request("GET", path)).body).toMatchObject({ ...board, name: "Relaunch" });
  });

  it("gets 403 when deleting the Board, inviting, or removing others", async () => {
    const { owner, ada, member, bob, path, members } = await sharedBoard();
    const { body: eve } = await signUp(server, "Eve");
    const { body: carl } = await signUp(server, "Carl");
    await owner.request("POST", members, { email: carl.email });

    for (const [method, target, body] of [
      ["DELETE", path],
      ["POST", members, { email: eve.email }],
      ["DELETE", `${members}/${ada.id}`],
      ["DELETE", `${members}/${carl.id}`],
      ["DELETE", `${members}/${eve.id}`],
    ] as const) {
      expect(await member.request(method, target, body)).toMatchObject({ status: 403, body: error });
    }
    expect((await owner.request("GET", path)).body.members).toEqual([ada, bob, carl]);
  });
});

describe("the Owner deleting a shared Board", () => {
  it("removes it for every Member", async () => {
    const { owner, member, path } = await sharedBoard();

    expect((await owner.request("DELETE", path)).status).toBe(204);
    expect((await member.request("GET", "/api/boards")).body).toEqual([]);
    expect((await member.request("GET", path)).status).toBe(404);
  });
});

describe("the member routes", () => {
  it("answer 401 without a login", async () => {
    const { bob, members } = await sharedBoard();
    const anyone = visitor(server);

    expect(await anyone.request("POST", members, { email: bob.email })).toMatchObject({ status: 401, body: error });
    expect(await anyone.request("DELETE", `${members}/${bob.id}`)).toMatchObject({ status: 401, body: error });
  });

  it("answer an outsider 404, as if the Board did not exist", async () => {
    const { owner, ada, bob, path, members } = await sharedBoard();
    const { user: outsider, body: eve } = await signUp(server, "Eve");

    for (const [method, target, body] of [
      ["POST", members, { email: eve.email }],
      ["DELETE", `${members}/${bob.id}`],
      ["DELETE", `${members}/${eve.id}`],
    ] as const) {
      const response = await outsider.request(method, target, body);
      expect(response).toMatchObject({ status: 404, body: { error: "That board does not exist" } });
    }
    expect((await owner.request("GET", path)).body.members).toEqual([ada, bob]);
  });
});

describe("the Cards of a Member who goes", () => {
  type Client = Awaited<ReturnType<typeof signUp>>["user"];

  /** A List on the Board with a Card for each of these Assignees, and how to read their Assignees. */
  async function cardsFor(owner: Client, path: string, assignees: (number | null)[]) {
    const { body: list } = await owner.request("POST", `${path}/lists`, { name: "To do" });
    for (const assigneeId of assignees) {
      expect((await owner.request("POST", `/api/lists/${list.id}/cards`, { title: "Print", assigneeId })).status).toBe(201);
    }
    return async () =>
      (await owner.request("GET", path)).body.lists.flatMap((list: { cards: { assigneeId: number | null }[] }) =>
        list.cards.map((card) => card.assigneeId),
      );
  }

  it.each(["the Owner removes them", "they leave"])("become unassigned on that Board only when %s", async (how) => {
    const { owner, ada, member, bob, path, members } = await sharedBoard();
    const { body: other } = await owner.request("POST", "/api/boards", { name: "Other" });
    await owner.request("POST", `/api/boards/${other.id}/members`, { email: bob.email });
    const here = await cardsFor(owner, path, [bob.id, ada.id, null, bob.id]);
    const alsoHere = await cardsFor(owner, path, []);
    const there = await cardsFor(owner, `/api/boards/${other.id}`, [bob.id]);

    const gone = await (how === "they leave" ? member : owner).request("DELETE", `${members}/${bob.id}`);

    expect(gone.status).toBe(204);
    expect(await here()).toEqual([null, ada.id, null, null]);
    expect(await alsoHere()).toEqual([null, ada.id, null, null]);
    expect(await there()).toEqual([bob.id]);

    await owner.request("POST", members, { email: bob.email });
    expect(await here()).toEqual([null, ada.id, null, null]);
  });

  it("are not left to them by a change made at the same time", async () => {
    for (let round = 0; round < 10; round++) {
      const { owner, bob, path, members } = await sharedBoard();
      const read = await cardsFor(owner, path, [null]);
      const { body: board } = await owner.request("GET", path);
      const list = board.lists[0];

      const [removed, changed, added] = await Promise.all([
        owner.request("DELETE", `${members}/${bob.id}`),
        owner.request("PATCH", `/api/cards/${list.cards[0].id}`, { assigneeId: bob.id }),
        owner.request("POST", `/api/lists/${list.id}/cards`, { title: "Post", assigneeId: bob.id }),
      ]);

      expect(removed.status).toBe(204);
      expect([200, 400]).toContain(changed.status);
      expect([201, 400]).toContain(added.status);
      expect((await read()).filter((assigneeId: number | null) => assigneeId !== null)).toEqual([]);
    }
  });

  // A race: a wrong lock order fails this only some of the time, so a single failure here is real.
  it("does not collide with the Lists being moved at the same time", async () => {
    for (let round = 0; round < 25; round++) {
      const { owner, bob, path, members } = await sharedBoard();
      const lists: number[] = [];
      for (const name of Array.from({ length: 30 }, (_, i) => `L${i}`)) lists.push((await owner.request("POST", `${path}/lists`, { name })).body.id);

      const responses = await Promise.all([
        owner.request("PATCH", `/api/lists/${lists[0]}`, { position: 29 }),
        owner.request("DELETE", `${members}/${bob.id}`),
        owner.request("PATCH", `/api/lists/${lists[29]}`, { position: 0 }),
        owner.request("DELETE", `/api/lists/${lists[1]}`),
      ]);

      expect(responses.map((response) => response.status)).toEqual([200, 204, 200, 204]);
    }
  }, 30_000);
});
