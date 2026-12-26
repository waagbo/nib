import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { boardWithPeople, newUser } from "../support/people.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(() => server?.close());

describe("adding a Member", () => {
  test.each(["owner", "member"] as const)("by the %s takes effect at once, ignoring the email's case", async (who) => {
    const people = await boardWithPeople(server);
    const alan = await newUser(server, "Alan Turing");

    const added = await people[who].post(`${people.path}/members`, { email: ` ${alan.user.email.toUpperCase()} ` });

    expect(added.status).toBe(201);
    expect(added.body).toEqual(alan.user);
    expect((await alan.get("/api/boards")).body).toEqual([people.board]);
    expect((await alan.get(people.path)).body.members).toEqual([people.owner.user, alan.user, people.member.user]);
  });
});

describe("adding a Member is refused", () => {
  test.each([
    ["an email no User has", { email: "nobody@example.com" }, 404, "No user with that email"],
    ["a blank email", { email: "  " }, 400, "Enter an email address"],
    ["no email", {}, 400, "Enter an email address"],
  ])("for %s", async (_case, body, status, error) => {
    const { owner, member, path } = await boardWithPeople(server);

    const response = await member.post(`${path}/members`, body);

    expect(response.status).toBe(status);
    expect(response.body).toEqual({ error });
    expect((await owner.get(path)).body.members).toEqual([owner.user, member.user]);
  });

  test.each(["owner", "member"] as const)("with 409 when the %s is already a Member", async (who) => {
    const people = await boardWithPeople(server);

    const response = await people.member.post(`${people.path}/members`, { email: people[who].user.email });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({ error: "That user is already a member" });
    expect((await people.owner.get(people.path)).body.members).toEqual([people.owner.user, people.member.user]);
  });
});

describe("removing a Member", () => {
  test("by the Owner hides the Board from them", async () => {
    const { owner, member, path } = await boardWithPeople(server);

    const removed = await owner.delete(`${path}/members/${member.user.id}`);

    expect(removed.status).toBe(204);
    expect((await member.get(path)).status).toBe(404);
    expect((await member.get("/api/boards")).body).toEqual([]);
    expect((await owner.get(path)).body.members).toEqual([owner.user]);
  });

  test("leaves their other Boards alone", async () => {
    const { owner, member, path } = await boardWithPeople(server);
    const other = (await owner.post("/api/boards", { name: "Compiler" })).body;
    await owner.post(`/api/boards/${other.id}/members`, { email: member.user.email });

    await owner.delete(`${path}/members/${member.user.id}`);

    expect((await member.get("/api/boards")).body).toEqual([other]);
  });

  test("oneself is how a Member leaves", async () => {
    const { owner, member, path } = await boardWithPeople(server);

    const left = await member.delete(`${path}/members/${member.user.id}`);

    expect(left.status).toBe(204);
    expect((await member.get(path)).status).toBe(404);
    expect((await member.get("/api/boards")).body).toEqual([]);
    expect((await owner.get(path)).body.members).toEqual([owner.user]);
  });

  test("by another Member who is not the Owner is refused with 403", async () => {
    const { owner, member, path } = await boardWithPeople(server);
    const alan = await newUser(server, "Alan Turing");
    await owner.post(`${path}/members`, { email: alan.user.email });

    const response = await member.delete(`${path}/members/${alan.user.id}`);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: "Only the owner can remove other members" });
    expect((await alan.get(path)).status).toBe(200);
  });

  test.each(["owner", "member"] as const)("who is the Owner is refused with 403 to the %s", async (who) => {
    const people = await boardWithPeople(server);

    const response = await people[who].delete(`${people.path}/members/${people.owner.user.id}`);

    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: "The owner cannot leave or be removed" });
    expect((await people.owner.get(people.path)).status).toBe(200);
  });

  test.each([
    ["a User who is not a Member", (outsiderId: number) => String(outsiderId)],
    ["no User", () => "999999"],
    ["something that is not an id", () => "abc"],
  ])("answers 404 for %s", async (_case, target) => {
    const { owner, outsider, path } = await boardWithPeople(server);

    const response = await owner.delete(`${path}/members/${target(outsider.user.id)}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "That user is not a member" });
  });
});

describe("the Members of a Board are hidden from others", () => {
  type People = Awaited<ReturnType<typeof boardWithPeople>>;
  const requests: [string, (client: People["outsider"], people: People) => ReturnType<People["outsider"]["get"]>][] = [
    ["adding", (client, { path }) => client.post(`${path}/members`, { email: client.user.email })],
    ["adding an unknown email", (client, { path }) => client.post(`${path}/members`, { email: "nobody@example.com" })],
    ["removing a Member", (client, { path, member }) => client.delete(`${path}/members/${member.user.id}`)],
    ["removing the Owner", (client, { path, owner }) => client.delete(`${path}/members/${owner.user.id}`)],
  ];

  test.each(requests)("%s answers 404 to a non-Member", async (_case, send) => {
    const people = await boardWithPeople(server);

    const response = await send(people.outsider, people);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: "Board not found" });
    expect((await people.owner.get(people.path)).body.members).toEqual([people.owner.user, people.member.user]);
  });

  test.each(requests)("%s answers 401 to a visitor", async (_case, send) => {
    const people = await boardWithPeople(server);
    const visitor = await newUser(server);
    visitor.cookie = "";

    expect((await send(visitor, people)).status).toBe(401);
  });
});

test("adding a Member while the Board is being deleted answers 201 or 404", async () => {
  const owner = await newUser(server);
  const alan = await newUser(server, "Alan Turing");

  for (let round = 0; round < 40; round++) {
    const board = (await owner.post("/api/boards", { name: "Brief" })).body;
    const path = `/api/boards/${board.id}`;

    const [added, deleted] = await Promise.all([
      owner.post(`${path}/members`, { email: alan.user.email }),
      owner.delete(path),
    ]);

    expect([201, 404]).toContain(added.status);
    expect(deleted.status).toBe(204);
  }
});
