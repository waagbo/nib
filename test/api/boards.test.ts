import { expect, test } from "vitest";
import { signedUp, startApp, uniqueEmail, visitor } from "./client.js";

const app = await startApp();

/** An owner, a member and an outsider, around one board. */
async function team() {
  const owner = await signedUp(app, "Olga");
  const member = await signedUp(app, "Mika");
  const outsider = await signedUp(app, "Otto");
  const board = (await owner.post("/api/boards", { name: "Roadmap" })).body;
  await owner.post(`/api/boards/${board.id}/members`, { email: member.user.email });
  return { owner, member, outsider, board, url: `/api/boards/${board.id}` };
}

test("a new board is yours and has no lists", async () => {
  const me = await signedUp(app);

  const created = await me.post("/api/boards", { name: "  Roadmap  " });

  expect(created.status).toBe(201);
  expect(created.body).toEqual({ id: expect.any(Number), name: "Roadmap", ownerId: me.user.id });
  expect((await me.get("/api/boards")).body).toEqual([created.body]);
  expect((await me.get(`/api/boards/${created.body.id}`)).body).toEqual({
    ...created.body,
    members: [me.user],
    lists: [],
  });
});

test("an invitation takes effect at once, whatever the capital letters", async () => {
  const { owner, member, outsider, board, url } = await team();

  const invited = await owner.post(`${url}/members`, { email: outsider.user.email.toUpperCase() });

  expect(invited).toMatchObject({ status: 201, body: outsider.user });
  expect((await outsider.get("/api/boards")).body).toEqual([board]);
  expect((await member.get(url)).body.members).toEqual([owner.user, member.user, outsider.user]);
});

test("inviting an email without an account, or a member, says why it failed", async () => {
  const { owner, member, url } = await team();

  const unknown = await owner.post(`${url}/members`, { email: uniqueEmail() });
  const twice = await owner.post(`${url}/members`, { email: member.user.email });

  expect(unknown).toMatchObject({ status: 400, body: { error: "There is no account with this email" } });
  expect(twice).toMatchObject({ status: 409, body: { error: "Mika is already a member" } });
});

test("the owner renames the board", async () => {
  const { owner, member, url } = await team();

  const renamed = await owner.patch(url, { name: "Plans" });

  expect(renamed).toMatchObject({ status: 200, body: { name: "Plans", ownerId: owner.user.id } });
  expect((await member.get(url)).body.name).toBe("Plans");
});

test("the owner deletes the board", async () => {
  const { owner, member, url } = await team();

  expect((await owner.delete(url)).status).toBe(204);
  expect((await member.get(url)).status).toBe(404);
  expect((await member.get("/api/boards")).body).toEqual([]);
});

test("a member cannot do what only the owner may", async () => {
  const { owner, member, outsider, url } = await team();

  expect((await member.patch(url, { name: "Mine" })).status).toBe(403);
  expect((await member.delete(url)).status).toBe(403);
  expect((await member.post(`${url}/members`, { email: outsider.user.email })).status).toBe(403);
  expect((await member.delete(`${url}/members/${owner.user.id}`)).status).toBe(403);
});

test("to anyone else, the board does not exist", async () => {
  const { owner, member, outsider, url } = await team();
  const missing = await outsider.get("/api/boards/2000000000");

  for (const answer of [
    await outsider.get(url),
    await outsider.patch(url, { name: "Mine" }),
    await outsider.delete(url),
    await outsider.post(`${url}/members`, { email: outsider.user.email }),
    await outsider.delete(`${url}/members/${member.user.id}`),
    await owner.get("/api/boards/abc"),
    await owner.get("/api/boards/99999999999999999999"),
  ]) {
    expect(answer).toMatchObject({ status: 404, body: missing.body });
  }
});

test("the owner removes a member", async () => {
  const { owner, member, url } = await team();

  expect((await owner.delete(`${url}/members/${member.user.id}`)).status).toBe(204);
  expect((await member.get(url)).status).toBe(404);
  expect((await owner.delete(`${url}/members/${member.user.id}`)).status).toBe(404);
});

test("a member can leave, and the owner cannot", async () => {
  const { owner, member, url } = await team();

  expect((await member.delete(`${url}/members/${member.user.id}`)).status).toBe(204);
  expect((await member.get("/api/boards")).body).toEqual([]);
  expect((await owner.delete(`${url}/members/${owner.user.id}`)).status).toBe(400);
});

test("every board request needs a login", async () => {
  const { url, owner } = await team();
  const nobody = visitor(app);

  for (const answer of [
    await nobody.get("/api/boards"),
    await nobody.post("/api/boards", { name: "x" }),
    await nobody.get(url),
    await nobody.patch(url, { name: "x" }),
    await nobody.delete(url),
    await nobody.post(`${url}/members`, { email: owner.user.email }),
    await nobody.delete(`${url}/members/${owner.user.id}`),
  ]) {
    expect(answer.status).toBe(401);
  }
});

test("a board name has 1 to 100 characters", async () => {
  const me = await signedUp(app);

  expect((await me.post("/api/boards", { name: "" })).status).toBe(400);
  expect((await me.post("/api/boards", { name: "a".repeat(101) })).status).toBe(400);
  expect((await me.post("/api/boards", { name: "a".repeat(100) })).status).toBe(201);
});
