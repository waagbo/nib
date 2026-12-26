// Checks the built app in a real Chrome. How to run it and what it can't tell you:
// docs/agents/browser-checks.md
import { randomBytes } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import { chromium } from "playwright";
import { startServer } from "../dist/server/server.js";

const PASSWORD = "correct horse";
const OWNER = "owner@example.com";
const MEMBER = "member@example.com";
// Long and unbroken on purpose: this is what pushes a layout wider than the screen.
const LONG_MEMBER = "bartholomew.featherstonehaugh.worthington@example-company.com";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("Set DATABASE_URL to a PostgreSQL database");
const shots = join(tmpdir(), "taskboard-browser-check");
const failures = [];

function check(passed, what) {
  console.log(`${passed ? "ok  " : "FAIL"} ${what}`);
  if (!passed) failures.push(what);
}

async function query(sql) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

/** Sets up one Board through the API, as an Owner and two other Members. */
async function seed(base) {
  const user = async (name, email) => {
    let cookie = "";
    const send = async (path, body) => {
      const response = await fetch(base + path, {
        method: "POST",
        headers: { "content-type": "application/json", cookie },
        body: JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`${path} answered ${response.status}`);
      cookie = response.headers.getSetCookie()[0]?.split(";")[0] ?? cookie;
      return response.json();
    };
    const { id } = await send("/api/signup", { name, email, password: PASSWORD });
    return { id, send };
  };
  const long = await user("Bartholomew Featherstonehaugh-Worthington", LONG_MEMBER);
  await user("Grace Hopper", MEMBER);
  const { send } = await user("Ada Lovelace", OWNER);
  const board = await send("/api/boards", { name: "Launch of the new website and everything around it" });
  await send("/api/boards", { name: "Supercalifragilisticexpialidocioussupercalifragilistic" });
  // Two besides the Owner, so that a Member sees a row with no button: someone else's.
  for (const email of [LONG_MEMBER, MEMBER]) await send(`/api/boards/${board.id}/members`, { email });
  for (const [name, count] of [["To do", 12], ["Doing", 3], ["Done and dusted, waiting for review", 0]]) {
    const list = await send(`/api/boards/${board.id}/lists`, { name });
    for (let n = 1; n <= count; n++) {
      const extra = n === 1 ? { dueDate: "2020-01-05", assigneeId: long.id } : {};
      await send(`/api/lists/${list.id}/cards`, { title: `${name} card ${n}`, ...extra });
    }
  }
}

const phone = (width) => ({ viewport: { width, height: 844 }, isMobile: true, hasTouch: true });
const desktop = { viewport: { width: 1280, height: 800 } };

/** A fresh browser for one User, on My boards. */
async function loggedIn(browser, base, email, options) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.goto(base);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.getByRole("heading", { name: "My boards" }).waitFor();
  return { context, page };
}

async function openBoard(page) {
  await page.getByRole("link", { name: /^Launch/ }).click();
  await page.getByRole("heading", { name: "Members" }).waitFor();
}

/** No screen may be wider than the window. A phone zooms out to fit, so compare with the set width. */
async function fits(page, width, screen) {
  const widest = await page.evaluate(() => {
    const dialog = document.querySelector("dialog[open]");
    const overflow = dialog ? dialog.scrollWidth - dialog.clientWidth : 0;
    return Math.max(innerWidth, document.documentElement.scrollWidth) + overflow;
  });
  check(widest <= width, `${screen} fits ${width}px${widest > width ? ` (needs ${widest}px)` : ""}`);
  await page.screenshot({ path: join(shots, `${width}-${screen.replace(/\W+/g, "-")}.png`), fullPage: true });
}

async function layout(browser, base) {
  for (const options of [phone(320), phone(390), desktop]) {
    const { width } = options.viewport;
    const visitor = await browser.newContext(options);
    const page = await visitor.newPage();
    await page.goto(base);
    await page.getByRole("button", { name: "Log in" }).waitFor();
    await fits(page, width, "log in");
    await page.getByRole("button", { name: "Sign up" }).click();
    await fits(page, width, "sign up");
    await visitor.close();
    // Both roles: they are shown different buttons, so their rows lay out differently.
    for (const [role, email] of [["Owner", OWNER], ["Member", MEMBER]]) {
      const { context, page } = await loggedIn(browser, base, email, options);
      if (role === "Owner") await fits(page, width, "My boards");
      await openBoard(page);
      await fits(page, width, `Board as ${role}`);
      await page.getByRole("button", { name: /^To do card 1\b/ }).click();
      await page.locator("dialog[open]").waitFor();
      await fits(page, width, `Card as ${role}`);
      await context.close();
    }
  }
}

const scrolled = (page) =>
  page.evaluate(() => ({ x: document.querySelector(".lists").scrollLeft, y: window.scrollY }));
const cardsIn = (page, list) =>
  page.locator(".list", { has: page.getByRole("heading", { name: list, exact: true }) }).locator("li").count();
const centre = async (locator) => {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

/** A phone on the Board, with real touch events. Each gesture gets its own, as they disturb each other. */
async function onPhone(browser, base, gesture) {
  const { context, page } = await loggedIn(browser, base, OWNER, phone(390));
  await openBoard(page);
  const cdp = await context.newCDPSession(page);
  const send = (type, point) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: point ? [point] : [] });
  const touch = {
    start: (point) => send("touchStart", point),
    move: async (from, to) => {
      for (let step = 1; step <= 10; step++) {
        await send("touchMove", {
          x: from.x + ((to.x - from.x) * step) / 10,
          y: from.y + ((to.y - from.y) * step) / 10,
        });
        await page.waitForTimeout(16);
      }
    },
    end: async () => {
      await send("touchEnd");
      await page.waitForTimeout(900);
    },
  };
  await gesture(page, touch, await centre(page.getByRole("button", { name: /^To do card 4\b/ })));
  await context.close();
}

async function dragging(browser, base) {
  await onPhone(browser, base, async (page, touch, card) => {
    await touch.start(card);
    await touch.move(card, { x: card.x, y: card.y - 200 });
    await touch.end();
    check((await scrolled(page)).y > 0, "a swipe up on a Card scrolls the page");
  });
  await onPhone(browser, base, async (page, touch, card) => {
    await touch.start(card);
    await touch.move(card, { x: card.x - 150, y: card.y });
    await touch.end();
    check((await scrolled(page)).x > 0, "a swipe sideways on a Card scrolls the Lists");
  });
  await onPhone(browser, base, async (page, touch, card) => {
    const edge = { x: 382, y: card.y };
    await touch.start(card);
    await page.waitForTimeout(500);
    await touch.move(card, edge);
    // Held at the edge until "Doing" is in reach. Too fast a scroll overshoots it.
    for (let tries = 0; tries < 40 && (await scrolled(page)).x < 200; tries++) {
      await touch.move(edge, { x: edge.x - 1, y: edge.y });
    }
    await touch.move(edge, { x: 200, y: card.y });
    await page.waitForTimeout(300);
    await touch.end();
    check((await cardsIn(page, "Doing")) === 4, "press and hold drags a Card into the next List");
  });

  const { context, page } = await loggedIn(browser, base, OWNER, desktop);
  await openBoard(page);
  const from = await centre(page.getByRole("button", { name: /^To do card 2\b/ }));
  const to = await centre(page.getByLabel("New card title in Done and dusted, waiting for review"));
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 10, from.y, { steps: 3 });
  await page.mouse.move(to.x, to.y, { steps: 20 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.waitForTimeout(500);
  await page.reload();
  await page.getByRole("heading", { name: "Members" }).waitFor();
  check(
    (await cardsIn(page, "Done and dusted, waiting for review")) === 1,
    "a mouse drags a Card into an empty List, and it is there after a reload",
  );
  await context.close();
}

const schema = `browsercheck_${randomBytes(8).toString("hex")}`;
await mkdir(shots, { recursive: true });
await query(`CREATE SCHEMA ${schema}`);
let server;
let browser;
try {
  const url = new URL(databaseUrl);
  url.searchParams.set("options", `-c search_path=${schema}`);
  server = await startServer({ databaseUrl: url.toString(), port: 0 });
  await seed(server.url);
  // Not localhost, which browsers trust as if it were HTTPS. A phone on the network gets no such trust.
  browser = await chromium.launch({
    channel: "chrome",
    args: ["--host-resolver-rules=MAP taskboard.lan 127.0.0.1", "--no-proxy-server"],
  });
  const base = `http://taskboard.lan:${server.port}`;
  await layout(browser, base);
  await dragging(browser, base);
} finally {
  await browser?.close();
  await server?.close();
  await query(`DROP SCHEMA ${schema} CASCADE`);
}
console.log(`\nScreenshots: ${shots}`);
if (failures.length) {
  console.error(`${failures.length} check(s) failed`);
  process.exitCode = 1;
}
