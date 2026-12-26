import { afterAll, beforeAll, expect, test } from "vitest";
import { boardWithPeople } from "../support/people.js";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(() => server?.close());

test("when two Members edit the same thing, the last write wins", async () => {
  const { owner, member, path } = await boardWithPeople(server);
  const list = (await owner.post(`${path}/lists`, { name: "To do" })).body;
  const card = (await owner.post(`/api/lists/${list.id}/cards`, { title: "A" })).body;

  // Neither is told of the other's change, or refused for not having seen it.
  expect((await owner.patch(path, { name: "Owner's" })).status).toBe(200);
  expect((await member.patch(path, { name: "Member's" })).status).toBe(200);
  expect((await member.patch(`/api/lists/${list.id}`, { name: "Member's" })).status).toBe(200);
  expect((await owner.patch(`/api/lists/${list.id}`, { name: "Owner's" })).status).toBe(200);
  expect((await owner.patch(`/api/cards/${card.id}`, { title: "Owner's", description: "Kept" })).status).toBe(200);
  expect((await member.patch(`/api/cards/${card.id}`, { title: "Member's" })).status).toBe(200);

  const board = (await owner.get(path)).body;
  expect(board.name).toBe("Member's");
  expect(board.lists[0].name).toBe("Owner's");
  // A field that the later write left out stays as the earlier one had it.
  expect(board.lists[0].cards[0]).toMatchObject({ title: "Member's", description: "Kept" });
});
