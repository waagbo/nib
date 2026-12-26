import { expect, it } from "vitest";
import { newEmail, start, visitor } from "./server.js";

it("keeps Users and their logins when the server starts again", async () => {
  const input = { name: "Ada", email: newEmail(), password: "correct horse" };
  const first = await start();
  const ada = visitor(first);
  const signup = await ada.request("POST", "/api/signup", input);
  await first.close();

  const second = await start();
  try {
    const again = visitor(second);
    again.cookie = ada.cookie;
    expect(await again.request("GET", "/api/me")).toMatchObject({ status: 200, body: signup.body });
    expect((await again.request("POST", "/api/login", input)).status).toBe(200);
  } finally {
    await second.close();
  }
});

it("keeps Boards and their Cards when the server starts again", async () => {
  const first = await start();
  const ada = visitor(first);
  await ada.request("POST", "/api/signup", { name: "Ada", email: newEmail(), password: "correct horse" });
  const { body: board } = await ada.request("POST", "/api/boards", { name: "Launch" });
  const { body: list } = await ada.request("POST", `/api/boards/${board.id}/lists`, { name: "To do" });
  const { body: card } = await ada.request("POST", `/api/lists/${list.id}/cards`, { title: "Print", dueDate: "2027-03-01" });
  await first.close();

  const second = await start();
  try {
    const again = visitor(second);
    again.cookie = ada.cookie;
    expect((await again.request("GET", `/api/boards/${board.id}`)).body.lists[0].cards).toEqual([card]);
    expect(await again.request("GET", "/api/boards")).toMatchObject({ status: 200, body: [board] });
  } finally {
    await second.close();
  }
});
