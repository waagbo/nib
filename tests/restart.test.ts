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

it("keeps Boards and the order of their Cards when the server starts again", async () => {
  const first = await start();
  const ada = visitor(first);
  await ada.request("POST", "/api/signup", { name: "Ada", email: newEmail(), password: "correct horse" });
  const { body: board } = await ada.request("POST", "/api/boards", { name: "Launch" });
  const { body: list } = await ada.request("POST", `/api/boards/${board.id}/lists`, { name: "To do" });
  const { body: card } = await ada.request("POST", `/api/lists/${list.id}/cards`, { title: "Print", dueDate: "2027-03-01" });
  const { body: done } = await ada.request("POST", `/api/boards/${board.id}/lists`, { name: "Done" });
  const add = (title: string) => ada.request("POST", `/api/lists/${done.id}/cards`, { title });
  const { body: post } = await add("Post");
  const { body: pack } = await add("Pack");
  const move = (id: number, position: number) => ada.request("POST", `/api/cards/${id}/move`, { listId: done.id, position });
  await move(pack.id, 0);
  await move(card.id, 1);
  await first.close();

  const second = await start();
  try {
    const again = visitor(second);
    again.cookie = ada.cookie;
    const { lists } = (await again.request("GET", `/api/boards/${board.id}`)).body;
    expect(lists.map((each: { cards: unknown[] }) => each.cards)).toEqual([
      [],
      [
        { ...pack, position: 0 },
        { ...card, listId: done.id, position: 1 },
        { ...post, position: 2 },
      ],
    ]);
    expect(await again.request("GET", "/api/boards")).toMatchObject({ status: 200, body: [board] });
  } finally {
    await second.close();
  }
});
