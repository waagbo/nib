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
