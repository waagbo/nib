import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { apiClient } from "../support/client.js";
import { boardWithPeople } from "../support/people.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(() => server?.close());

type People = Awaited<ReturnType<typeof boardWithPeople>>;

/** Adds Lists with these names, in order. */
async function addLists({ owner, path }: People, ...names: string[]) {
  const lists: { id: number; name: string; position: number }[] = [];
  for (const name of names) lists.push((await owner.post(`${path}/lists`, { name })).body);
  return lists;
}

/** The names and positions of the Board's Lists, in the order it answers them. */
async function listsOn({ owner, path }: People) {
  const lists: { name: string; position: number }[] = (await owner.get(path)).body.lists;
  return lists.map(({ name, position }) => [name, position]);
}

describe("adding a List", () => {
  test.each(["owner", "member"] as const)("by the %s places it last", async (who) => {
    const people = await boardWithPeople(server);
    await addLists(people, "To do");

    const added = await people[who].post(`${people.path}/lists`, { name: "  Doing " });

    expect(added.status).toBe(201);
    expect(added.body).toEqual({ id: expect.any(Number), name: "Doing", position: 1 });
    expect((await people.owner.get(people.path)).body.lists).toEqual([
      { id: expect.any(Number), name: "To do", position: 0, cards: [] },
      { ...added.body, cards: [] },
    ]);
  });

  test.each([
    ["a blank name", { name: "  " }],
    ["no name", {}],
  ])("answers 400 for %s", async (_case, body) => {
    const people = await boardWithPeople(server);

    const response = await people.member.post(`${people.path}/lists`, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "Enter a name for the list" });
    expect(await listsOn(people)).toEqual([]);
  });

  test("at the same moment as others leaves no duplicate or missing positions", async () => {
    const people = await boardWithPeople(server);

    const answers = await Promise.all(
      Array.from({ length: 10 }, (_, n) => people.owner.post(`${people.path}/lists`, { name: `List ${n}` })),
    );

    expect(answers.map((answer) => answer.status)).toEqual(Array(10).fill(201));
    expect((await listsOn(people)).map(([, position]) => position)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
});

describe("renaming a List", () => {
  test.each(["owner", "member"] as const)("is allowed for the %s and keeps its place", async (who) => {
    const people = await boardWithPeople(server);
    const [, doing] = await addLists(people, "To do", "Doing", "Done");

    const renamed = await people[who].patch(`/api/lists/${doing!.id}`, { name: " In progress " });

    expect(renamed.status).toBe(200);
    expect(renamed.body).toEqual({ id: doing!.id, name: "In progress", position: 1 });
    expect(await listsOn(people)).toEqual([["To do", 0], ["In progress", 1], ["Done", 2]]);
  });
});

describe("moving a List", () => {
  test.each([
    ["to the left", "C", 0, ["C", "A", "B", "D"]],
    ["to the right", "A", 2, ["B", "C", "A", "D"]],
    ["to where it is", "B", 1, ["A", "B", "C", "D"]],
    ["past the end", "A", 99, ["B", "C", "D", "A"]],
    ["far past the end", "B", 1e20, ["A", "C", "D", "B"]],
  ])("%s makes the others make room", async (_case, name, position, order) => {
    const people = await boardWithPeople(server);
    const lists = await addLists(people, "A", "B", "C", "D");
    const moving = lists.find((list) => list.name === name)!;

    const moved = await people.member.patch(`/api/lists/${moving.id}`, { position });

    expect(moved.status).toBe(200);
    expect(moved.body).toEqual({ id: moving.id, name, position: order.indexOf(name) });
    expect(await listsOn(people)).toEqual(order.map((each, index) => [each, index]));
  });

  test("can rename it at the same time", async () => {
    const people = await boardWithPeople(server);
    const [, b] = await addLists(people, "A", "B");

    const moved = await people.owner.patch(`/api/lists/${b!.id}`, { name: "New", position: 0 });

    expect(moved.body).toEqual({ id: b!.id, name: "New", position: 0 });
    expect(await listsOn(people)).toEqual([["New", 0], ["A", 1]]);
  });

  test("at the same moment as others leaves no duplicate or missing positions", async () => {
    const people = await boardWithPeople(server);
    const lists = await addLists(people, "A", "B", "C", "D", "E", "F");

    for (let round = 0; round < 5; round++) {
      const answers = await Promise.all(
        lists.map((list, n) => people.owner.patch(`/api/lists/${list.id}`, { position: (n * 5 + round) % 6 })),
      );

      expect(answers.map((answer) => answer.status)).toEqual(Array(6).fill(200));
      const after = await listsOn(people);
      expect(after.map(([, position]) => position)).toEqual([0, 1, 2, 3, 4, 5]);
      expect(after.map(([name]) => name).sort()).toEqual(["A", "B", "C", "D", "E", "F"]);
    }
  });
});

describe("changing a List is refused with 400", () => {
  const blank = "Enter a name for the list";
  const position = "The position must be a whole number, 0 or more";

  test.each([
    ["a blank name", { name: "  " }, blank],
    ["a name that is not text", { name: null }, blank],
    ["a negative position", { position: -1 }, position],
    ["a position that is not whole", { position: 0.5 }, position],
    ["a position that is text", { position: "0" }, position],
    ["a position of null", { position: null }, position],
    ["a good name with a bad position", { name: "New", position: -1 }, position],
    ["a good position with a blank name", { name: "", position: 0 }, blank],
    ["neither a name nor a position", {}, "Give a new name or position"],
  ])("for %s, changing nothing", async (_case, body, error) => {
    const people = await boardWithPeople(server);
    const [, b] = await addLists(people, "A", "B");

    const response = await people.owner.patch(`/api/lists/${b!.id}`, body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error });
    expect(await listsOn(people)).toEqual([["A", 0], ["B", 1]]);
  });
});

describe("deleting a List", () => {
  test.each(["owner", "member"] as const)("is allowed for the %s and closes the gap", async (who) => {
    const people = await boardWithPeople(server);
    const [, b] = await addLists(people, "A", "B", "C");

    const deleted = await people[who].delete(`/api/lists/${b!.id}`);

    expect(deleted.status).toBe(204);
    expect(await listsOn(people)).toEqual([["A", 0], ["C", 1]]);
  });

  test("at the same moment as moves and adds leaves no duplicate or missing positions", async () => {
    const people = await boardWithPeople(server);
    const [a, b, c, d, e] = await addLists(people, "A", "B", "C", "D", "E");
    const { owner, path } = people;

    const answers = await Promise.all([
      owner.delete(`/api/lists/${b!.id}`),
      owner.patch(`/api/lists/${e!.id}`, { position: 0 }),
      owner.delete(`/api/lists/${a!.id}`),
      owner.post(`${path}/lists`, { name: "F" }),
      owner.patch(`/api/lists/${c!.id}`, { position: 4 }),
      owner.delete(`/api/lists/${d!.id}`),
    ]);

    expect(answers.map((answer) => answer.status)).toEqual([204, 200, 204, 201, 200, 204]);
    const after = await listsOn(people);
    expect(after.map(([, position]) => position)).toEqual([0, 1, 2]);
    expect(after.map(([name]) => name).sort()).toEqual(["C", "E", "F"]);
  });

  test("twice answers 404 the second time", async () => {
    const people = await boardWithPeople(server);
    const [a] = await addLists(people, "A");
    await people.owner.delete(`/api/lists/${a!.id}`);

    const again = await people.owner.delete(`/api/lists/${a!.id}`);

    expect(again.status).toBe(404);
    expect(again.body).toEqual({ error: "List not found" });
  });

  test("along with its Board works", async () => {
    const people = await boardWithPeople(server);
    await addLists(people, "A", "B");

    expect((await people.owner.delete(people.path)).status).toBe(204);
  });
});

describe("Lists are hidden from others", () => {
  type Client = ReturnType<typeof apiClient>;
  type Target = { boardPath: string; listPath: string };
  const requests: [string, string, (client: Client, target: Target) => ReturnType<Client["get"]>][] = [
    ["adding", "Board not found", (client, { boardPath }) => client.post(`${boardPath}/lists`, { name: "Mine" })],
    ["adding with no name", "Board not found", (client, { boardPath }) => client.post(`${boardPath}/lists`, {})],
    ["renaming", "List not found", (client, { listPath }) => client.patch(listPath, { name: "Mine" })],
    ["moving", "List not found", (client, { listPath }) => client.patch(listPath, { position: 1 })],
    ["changing to nonsense", "List not found", (client, { listPath }) => client.patch(listPath, { position: -1 })],
    ["deleting", "List not found", (client, { listPath }) => client.delete(listPath)],
  ];

  async function target() {
    const people = await boardWithPeople(server);
    const [a] = await addLists(people, "A", "B");
    return { people, boardPath: people.path, listPath: `/api/lists/${a!.id}` };
  }

  test.each(requests)("%s answers 404 to a non-Member", async (_case, error, send) => {
    const { people, ...paths } = await target();

    const response = await send(people.outsider, paths);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error });
    expect(await send(people.outsider, { boardPath: "/api/boards/999999", listPath: "/api/lists/999999" })).toEqual(
      response,
    );
    expect(await listsOn(people)).toEqual([["A", 0], ["B", 1]]);
  });

  test.each(requests)("%s answers 401 to a visitor", async (_case, _error, send) => {
    const paths = await target();

    expect((await send(apiClient(() => server.url), paths)).status).toBe(401);
  });

  test.each(["abc", "1.5", "-1", "99999999999999999999"])("the address of List %s answers 404", async (id) => {
    const { owner } = await boardWithPeople(server);

    const response = await owner.delete(`/api/lists/${id}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "List not found" });
  });
});

test("changing Lists while being removed from the Board answers success or 404", async () => {
  for (let round = 0; round < 20; round++) {
    const people = await boardWithPeople(server);
    const [a] = await addLists(people, "A", "B");
    const { owner, member, path } = people;

    const [added, moved, removed] = await Promise.all([
      member.post(`${path}/lists`, { name: "C" }),
      member.patch(`/api/lists/${a!.id}`, { position: 1 }),
      owner.delete(`${path}/members/${member.user.id}`),
    ]);

    expect([201, 404]).toContain(added.status);
    expect([200, 404]).toContain(moved.status);
    expect(removed.status).toBe(204);
  }
});

test("a restart keeps Lists in their order", async () => {
  const people = await boardWithPeople(server);
  const [, b] = await addLists(people, "A", "B");
  await people.owner.patch(`/api/lists/${b!.id}`, { position: 0 });

  await server.restart();

  expect(await listsOn(people)).toEqual([["B", 0], ["A", 1]]);
});
