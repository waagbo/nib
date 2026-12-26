import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { startTestApp, type TestApp } from "../support/app.js";

let t: TestApp;
beforeAll(async () => { t = await startTestApp(); });
afterAll(async () => { await t?.close(); });

async function team() {
  const owner = await t.signedUp("Owner");
  const member = await t.signedUp("Member");
  const outsider = await t.signedUp("Outsider");
  const board = (await owner.post("/api/boards", { name: "Work" })).body;
  await owner.post(`/api/boards/${board.id}/members`, { email: member.user.email });
  return { owner, member, outsider, board, url: `/api/boards/${board.id}` };
}

describe("boards", () => {
  test("the creator is owner and member", async () => {
    const ada = await t.signedUp("Ada");
    const res = await ada.post("/api/boards", { name: "  Launch " });
    expect(res.status).toBe(201);
    expect(res.body).toEqual({ id: expect.any(Number), name: "Launch", ownerId: ada.user.id });
    expect((await ada.get("/api/boards")).body).toEqual([res.body]);
    expect((await ada.get(`/api/boards/${res.body.id}`)).body).toEqual({ ...res.body, members: [ada.user], lists: [] });
  });

  test.each(["", "   ", "x".repeat(101)])("refuses the name %j", async (name) => {
    const ada = await t.signedUp("Ada");
    expect((await ada.post("/api/boards", { name })).status).toBe(400);
  });

  test("every member can rename; only the owner can delete", async () => {
    const { owner, member, url } = await team();
    expect((await member.patch(url, { name: "Renamed" })).body.name).toBe("Renamed");
    expect((await member.delete(url)).status).toBe(403);
    expect((await owner.delete(url)).status).toBe(204);
    expect((await owner.get(url)).status).toBe(404);
    expect((await member.get("/api/boards")).body).toEqual([]);
  });

  test("to someone who is not a member, a board answers not found", async () => {
    const { outsider, url } = await team();
    const replies = [
      await outsider.get(url),
      await outsider.patch(url, { name: "Mine" }),
      await outsider.delete(url),
      await outsider.post(`${url}/members`, { email: outsider.user.email }),
      await outsider.delete(`${url}/members/${outsider.user.id}`),
    ];
    expect(replies.map((r) => r.status)).toEqual([404, 404, 404, 404, 404]);
    expect((await outsider.get("/api/boards")).body).toEqual([]);
  });

  test.each(["abc", "0", "1.5", "99999999999"])("a board id of %s is not found", async (id) => {
    const ada = await t.signedUp("Ada");
    expect((await ada.get(`/api/boards/${id}`)).status).toBe(404);
  });

  test("without a login every board request answers 401", async () => {
    const { url } = await team();
    const anyone = t.client();
    const replies = [
      await anyone.get("/api/boards"),
      await anyone.post("/api/boards", { name: "x" }),
      await anyone.get(url),
      await anyone.delete(url),
    ];
    expect(replies.map((r) => r.status)).toEqual([401, 401, 401, 401]);
  });
});

describe("members", () => {
  test("the owner invites by email in any case", async () => {
    const { owner, outsider, url } = await team();
    const res = await owner.post(`${url}/members`, { email: ` ${outsider.user.email.toUpperCase()} ` });
    expect(res.status).toBe(201);
    expect(res.body).toEqual(outsider.user);
    expect((await outsider.get(url)).body.members).toHaveLength(3);
  });

  test("inviting an email with no account says so", async () => {
    const { owner, url } = await team();
    const res = await owner.post(`${url}/members`, { email: "nobody@example.com" });
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/no account/i);
  });

  test("inviting a member again is refused, also at the same moment", async () => {
    const { owner, member, outsider, url } = await team();
    expect((await owner.post(`${url}/members`, { email: member.user.email })).status).toBe(409);
    const invite = () => owner.post(`${url}/members`, { email: outsider.user.email });
    expect((await Promise.all([invite(), invite()])).map((r) => r.status).sort()).toEqual([201, 409]);
  });

  test("a member cannot invite or remove others", async () => {
    const { owner, member, outsider, url } = await team();
    expect((await member.post(`${url}/members`, { email: outsider.user.email })).status).toBe(403);
    expect((await member.delete(`${url}/members/${owner.user.id}`)).status).toBe(403);
  });

  test("the owner removes a member, and a member can leave", async () => {
    const { owner, member, url } = await team();
    expect((await owner.delete(`${url}/members/${member.user.id}`)).status).toBe(204);
    expect((await member.get(url)).status).toBe(404);
    await owner.post(`${url}/members`, { email: member.user.email });
    expect((await member.delete(`${url}/members/${member.user.id}`)).status).toBe(204);
    expect((await member.get(url)).status).toBe(404);
  });

  test("the owner cannot leave or be removed", async () => {
    const { owner, url } = await team();
    expect((await owner.delete(`${url}/members/${owner.user.id}`)).status).toBe(403);
    expect((await owner.get(url)).status).toBe(200);
  });

  test("removing someone who is not a member is not found", async () => {
    const { owner, outsider, url } = await team();
    expect((await owner.delete(`${url}/members/${outsider.user.id}`)).status).toBe(404);
  });
});
