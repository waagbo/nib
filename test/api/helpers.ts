import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before } from "node:test";
import { createApp } from "../../src/server/app.js";
import { connect, type Db } from "../../src/server/db.js";
import { prepareTables } from "../../src/server/schema.js";
import type { Board, BoardDetail, Card, List, User } from "../../src/shared/types.js";
import { temporaryDatabase } from "../database.js";

/** Starts the API on an empty database for the tests in one file. */
export function testServer() {
  let base = "";
  let db: Db;
  let stop: () => Promise<void>;

  before(async () => {
    const database = await temporaryDatabase();
    db = connect(database.url);
    await prepareTables(db);
    const server = createApp(db).listen(0);
    await new Promise((resolve) => server.once("listening", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
    stop = async () => {
      server.closeAllConnections();
      server.close();
      await db.end();
      await database.drop();
    };
  });
  after(() => stop?.());

  /** A browser of its own: it keeps the session cookie. */
  function client() {
    let cookie = "";
    async function send(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
      const response = await fetch(base + path, {
        method,
        headers: { ...(body !== undefined && { "Content-Type": "application/json" }), cookie, ...headers },
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
      });
      const set = response.headers.get("set-cookie");
      if (set) cookie = set.split(";")[0]!;
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : undefined, setCookie: set };
    }
    async function expect<T>(status: number, method: string, path: string, body?: unknown): Promise<T> {
      const response = await send(method, path, body);
      assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(response.body)}`);
      return response.body as T;
    }
    return { send, expect };
  }

  let users = 0;
  async function signUp(name = "Ada") {
    const c = client();
    const email = `user${++users}@example.com`;
    const user = await c.expect<User>(201, "POST", "/signup", { name, email, password: "password123" });
    return { ...c, user };
  }

  /** A board with two lists, the first holding cards with these titles. */
  async function boardWithCards(owner: Awaited<ReturnType<typeof signUp>>, titles: string[] = []) {
    const board = await owner.expect<Board>(201, "POST", "/boards", { name: "Work" });
    const todo = await owner.expect<List>(201, "POST", `/boards/${board.id}/lists`, { name: "To do" });
    const done = await owner.expect<List>(201, "POST", `/boards/${board.id}/lists`, { name: "Done" });
    const cards: Card[] = [];
    for (const title of titles) {
      cards.push(await owner.expect<Card>(201, "POST", `/lists/${todo.id}/cards`, { title }));
    }
    const read = () => owner.expect<BoardDetail>(200, "GET", `/boards/${board.id}`);
    /** The card titles in each list, after checking that positions have no gaps. */
    const titlesByList = async () =>
      (await read()).lists.map((list) => {
        assert.deepEqual(
          list.cards.map((c) => c.position),
          list.cards.map((_, i) => i),
        );
        return list.cards.map((c) => c.title);
      });
    return { board, todo, done, cards, read, titlesByList };
  }

  return { client, signUp, boardWithCards, db: () => db };
}
