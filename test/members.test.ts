import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addedMember, notFound, ownedBoard, signedUp, testServer, type Client } from "./support.js";

let server: Awaited<ReturnType<typeof testServer>>;
beforeAll(async () => {
  server = await testServer();
});
afterAll(() => server.close());

describe("inviting a User", () => {
  it("answers 201 with the User, who is then a Member and sees the Board", async () => {
    const { browser: owner, user: ownerUser, board, path } = await ownedBoard(server);
    const { browser, user } = await signedUp(server);
    expect(await owner.post(`${path}/members`, { email: user.email })).toMatchObject({ status: 201, body: user });
    expect((await browser.get("/api/boards")).body).toEqual([board]);
    expect((await browser.get(path)).body.members).toEqual([ownerUser, user]);
  });

  it("matches the email in any letter case", async () => {
    const { browser: owner, path } = await ownedBoard(server);
    const { user } = await signedUp(server);
    const invited = await owner.post(`${path}/members`, { email: ` ${user.email.toUpperCase()} ` });
    expect(invited).toMatchObject({ status: 201, body: user });
  });

  it("is allowed for a Member who is not the Owner", async () => {
    const { browser: owner, path } = await ownedBoard(server);
    const { browser } = await addedMember(server, owner, path);
    const { user } = await signedUp(server);
    expect((await browser.post(`${path}/members`, { email: user.email })).status).toBe(201);
  });

  it("answers 404 for an email no User has", async () => {
    const { browser, path } = await ownedBoard(server);
    expect(await browser.post(`${path}/members`, { email: "nobody@example.com" })).toMatchObject({
      status: 404,
      body: { error: "No User has that email. Ask them to sign up first." },
    });
  });

  it("answers 409 for someone who is already a Member, including oneself", async () => {
    const { browser: owner, user: ownerUser, path } = await ownedBoard(server);
    const { user } = await addedMember(server, owner, path);
    for (const email of [user.email, ownerUser.email]) {
      expect(await owner.post(`${path}/members`, { email })).toMatchObject({
        status: 409,
        body: { error: "They are already a Member of this board" },
      });
    }
    expect((await owner.get(path)).body.members).toHaveLength(2);
  });

  it.each([
    ["no email", {}, "Email can't be blank"],
    ["something that is not an email", { email: "someone" }, "Enter a valid email address"],
  ])("answers 400 for %s", async (_case, body, error) => {
    const { browser, path } = await ownedBoard(server);
    expect(await browser.post(`${path}/members`, body)).toMatchObject({ status: 400, body: { error } });
  });

  it("answers 404 to a non-Member, who can't get in that way", async () => {
    const { path } = await ownedBoard(server);
    const { browser, user } = await signedUp(server);
    expect(await browser.post(`${path}/members`, { email: user.email })).toMatchObject(notFound);
    expect(await browser.get(path)).toMatchObject(notFound);
  });
});

describe("removing and leaving", () => {
  it("lets the Owner remove a Member, who no longer sees the Board and gets 404 on it", async () => {
    const { browser: owner, user: ownerUser, path } = await ownedBoard(server);
    const { browser, user } = await addedMember(server, owner, path);
    expect((await owner.delete(`${path}/members/${user.id}`)).status).toBe(204);
    expect((await owner.get(path)).body.members).toEqual([ownerUser]);
    expect((await browser.get("/api/boards")).body).toEqual([]);
    expect(await browser.get(path)).toMatchObject(notFound);
    expect(await browser.patch(path, { name: "Still mine" })).toMatchObject(notFound);
  });

  it("lets a Member who is not the Owner leave, after which the Board is gone for them", async () => {
    const { browser: owner, user: ownerUser, path } = await ownedBoard(server);
    const { browser, user } = await addedMember(server, owner, path);
    expect((await browser.delete(`${path}/members/${user.id}`)).status).toBe(204);
    expect((await owner.get(path)).body.members).toEqual([ownerUser]);
    expect((await browser.get("/api/boards")).body).toEqual([]);
    expect(await browser.get(path)).toMatchObject(notFound);
  });

  it("lets someone who left be invited again", async () => {
    const { browser: owner, path } = await ownedBoard(server);
    const { browser, user } = await addedMember(server, owner, path);
    await browser.delete(`${path}/members/${user.id}`);
    expect((await owner.post(`${path}/members`, { email: user.email })).status).toBe(201);
    expect((await browser.get(path)).status).toBe(200);
  });

  it("answers 403 to a Member who tries to remove another Member or a stranger", async () => {
    const { browser: owner, path } = await ownedBoard(server);
    const { browser } = await addedMember(server, owner, path);
    const { user: other } = await addedMember(server, owner, path);
    for (const id of [other.id, 999999]) {
      expect(await browser.delete(`${path}/members/${id}`)).toMatchObject({
        status: 403,
        body: { error: "Only the Owner can remove other Members" },
      });
    }
    expect((await owner.get(path)).body.members).toHaveLength(3);
  });

  it("answers 403 when the Owner would leave or be removed", async () => {
    const { browser: owner, user: ownerUser, path } = await ownedBoard(server);
    const { browser } = await addedMember(server, owner, path);
    const ownerPath = `${path}/members/${ownerUser.id}`;
    expect(await owner.delete(ownerPath)).toMatchObject({
      status: 403,
      body: { error: "The Owner can't leave or be removed" },
    });
    expect(await browser.delete(ownerPath)).toMatchObject({ status: 403 });
    expect((await owner.get(path)).body.members).toHaveLength(2);
  });

  it.each(["999999", "abc", "99999999999"])("answers 404 to the Owner removing the user id %s", async (id) => {
    const { browser, path } = await ownedBoard(server);
    expect(await browser.delete(`${path}/members/${id}`)).toMatchObject({
      status: 404,
      body: { error: "They are not a Member of this board" },
    });
  });

  it("answers 404 to a non-Member and removes nobody", async () => {
    const { browser: owner, path } = await ownedBoard(server);
    const { user } = await addedMember(server, owner, path);
    const { browser } = await signedUp(server);
    expect(await browser.delete(`${path}/members/${user.id}`)).toMatchObject(notFound);
    expect((await owner.get(path)).body.members).toHaveLength(2);
  });
});

/** A Board with a List, and a Member of it who is not the Owner. */
async function boardWithMember() {
  const made = await ownedBoard(server);
  const { browser, user } = await addedMember(server, made.browser, made.path);
  const { body: list } = await made.browser.post(`${made.path}/lists`, { name: "To do" });
  const cardsPath = `/api/lists/${list.id}/cards`;
  return { owner: made.browser, ownerUser: made.user, path: made.path, cardsPath, browser, user };
}

const assignees = async (browser: Client, path: string) =>
  (await browser.get(path)).body.lists.flatMap((list: { cards: { assigneeId: number | null }[] }) =>
    list.cards.map((card) => card.assigneeId),
  );

describe("the Cards of someone who is no longer a Member", () => {
  it.each(["leaves", "is removed"])("become unassigned when a Member %s, on that Board only", async (how) => {
    const { owner, ownerUser, path, cardsPath, browser, user } = await boardWithMember();
    await owner.post(cardsPath, { title: "Theirs", assigneeId: user.id, dueDate: "2027-03-01" });
    await owner.post(cardsPath, { title: "Owner's", assigneeId: ownerUser.id });
    const { body: doing } = await owner.post(`${path}/lists`, { name: "Doing" });
    await owner.post(`/api/lists/${doing.id}/cards`, { title: "Also theirs", assigneeId: user.id });
    // Another Board they stay on.
    const other = await ownedBoard(server);
    await other.browser.post(`${other.path}/members`, { email: user.email });
    const { body: otherList } = await other.browser.post(`${other.path}/lists`, { name: "To do" });
    await other.browser.post(`/api/lists/${otherList.id}/cards`, { title: "Elsewhere", assigneeId: user.id });

    const leaver = how === "leaves" ? browser : owner;
    expect((await leaver.delete(`${path}/members/${user.id}`)).status).toBe(204);
    expect(await assignees(owner, path)).toEqual([null, ownerUser.id, null]);
    expect((await owner.get(path)).body.lists[0].cards[0].dueDate).toBe("2027-03-01");
    expect(await assignees(other.browser, other.path)).toEqual([user.id]);

    // Inviting them again doesn't give the Cards back.
    await owner.post(`${path}/members`, { email: user.email });
    expect(await assignees(owner, path)).toEqual([null, ownerUser.id, null]);
  });

  it("include any being assigned to them at the same moment", async () => {
    const { owner, path, cardsPath, user } = await boardWithMember();
    const { body: card } = await owner.post(cardsPath, { title: "A" });
    for (let round = 0; round < 10; round++) {
      const answers = await Promise.all([
        owner.patch(`/api/cards/${card.id}`, { assigneeId: user.id }),
        owner.post(cardsPath, { title: `B${round}`, assigneeId: user.id }),
        owner.delete(`${path}/members/${user.id}`),
      ]);
      expect(answers[2].status).toBe(204);
      expect(new Set(await assignees(owner, path))).toEqual(new Set([null]));
      await owner.post(`${path}/members`, { email: user.email });
    }
  });
});

describe("without a session", () => {
  it.each([
    ["POST", "/api/boards/1/members"],
    ["DELETE", "/api/boards/1/members/1"],
  ])("%s %s answers 401", async (method, path) => {
    expect((await server.client().request(method, path)).status).toBe(401);
  });
});
