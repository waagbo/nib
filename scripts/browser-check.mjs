// Serves the built app on a throwaway database with a seeded Board, for checking screens in a browser.
// Stop it with Ctrl-C or SIGTERM: the server stops and the database is dropped.
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";

const { DATABASE_URL, PORT = "3999" } = process.env;
if (!DATABASE_URL) throw new Error("Set DATABASE_URL");

// Named after this process, so that it is never the app's or the tests' database, nor another check's.
const name = `taskboard_check_${process.pid}`;
const urlOf = (database) => Object.assign(new URL(DATABASE_URL), { pathname: `/${database}` }).href;

async function admin(sql) {
  const client = new pg.Client({ connectionString: urlOf("postgres") });
  await client.connect();
  await client.query(sql);
  await client.end();
}

await admin(`CREATE DATABASE ${name}`);
const server = spawn(process.execPath, [fileURLToPath(new URL("../dist/server/main.js", import.meta.url))], {
  env: { ...process.env, DATABASE_URL: urlOf(name), PORT },
  stdio: ["ignore", "pipe", "inherit"],
});
const exited = new Promise((resolve) => server.once("exit", resolve));
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => server.kill());

try {
  // Its first output says that it is listening. A port in use makes it exit instead.
  await new Promise((resolve, reject) => {
    server.stdout.once("data", resolve);
    server.once("exit", () => reject(new Error("The server did not start. Run `npm run build`, and check the port.")));
  });
  await seed(`http://localhost:${PORT}`);
  await exited;
} finally {
  server.kill();
  await admin(`DROP DATABASE ${name} WITH (FORCE)`);
}

async function seed(origin) {
  let cookie = "";
  async function post(path, body) {
    const response = await fetch(`${origin}/api${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
    cookie = response.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    return response.json();
  }

  const login = { email: "check@example.test", password: "password123" };
  await post("/signup", { name: "Check User", ...login });
  const board = await post("/boards", { name: "Check board" });
  const lists = {};
  for (const list of ["To do", "Doing", "Done"]) lists[list] = await post(`/boards/${board.id}/lists`, { name: list });
  // One Overdue Card, plain ones, and an empty List.
  await post(`/lists/${lists["To do"].id}/cards`, { title: "A", dueDate: "2020-01-01" });
  await post(`/lists/${lists["To do"].id}/cards`, { title: "B" });
  await post(`/lists/${lists["To do"].id}/cards`, { title: "C" });
  await post(`/lists/${lists["Doing"].id}/cards`, { title: "D" });
  console.log(`Ready: ${origin}/#/boards/${board.id}  (log in as ${login.email} / ${login.password})`);
}
