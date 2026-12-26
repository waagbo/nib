import { afterAll, beforeAll, expect, test } from "vitest";
import { startTestServer, type TestServer } from "../support/server.js";

let server: TestServer;
beforeAll(async () => {
  server = await startTestServer();
});
afterAll(() => server?.close());

test.each(["/", "/boards/42", "/boards/42/cards/7", "/anything.else"])("loading %s serves the app", async (path) => {
  const response = await fetch(server.url + path);

  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("text/html");
  expect(await response.text()).toContain('<div id="root">');
});

test("a missing script or stylesheet is 404, not the app", async () => {
  expect((await fetch(`${server.url}/assets/gone.js`)).status).toBe(404);
});
