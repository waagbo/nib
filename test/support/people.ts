import { password } from "./password.js";
import { apiClient } from "./client.js";
import type { TestServer } from "./server.js";

let signups = 0;

/** A client logged in as a new User. */
export async function newUser(server: TestServer, name = "Ada Lovelace") {
  const client = apiClient(() => server.url);
  const email = `user${++signups}@example.com`;
  const signup = await client.post("/api/signup", { name, email, password });
  return Object.assign(client, { user: signup.body as { id: number; name: string; email: string } });
}

/** A Board with its Owner, another Member and a User who is neither. */
export async function boardWithPeople(server: TestServer) {
  const owner = await newUser(server, "Ada Lovelace");
  const member = await newUser(server, "Grace Hopper");
  const outsider = await newUser(server, "Mallory");
  const board = (await owner.post("/api/boards", { name: "Engine" })).body;
  const path = `/api/boards/${board.id}`;
  await owner.post(`${path}/members`, { email: member.user.email });
  return { owner, member, outsider, board, path };
}
