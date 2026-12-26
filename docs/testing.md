# Testing

Before a merge, run `npm test`. The type check, all API tests and all browser tests must pass. No CI service runs them, so a person starts them.

![Testing](testing/testing.drawio.svg)

## Setup

- Run `npm install`. For the browser tests, run `npx playwright install chromium` one time.
- Start PostgreSQL 16. The tests need a role that can create databases.
- The default is `postgres://taskboard:taskboard@127.0.0.1:5432/taskboard`. To use a different one, set `TEST_DATABASE_URL`.
- Keep port 3000 free for `test/api/process.test.ts`, and port 3100 for the browser tests.
- Do not start two browser test runs on one PostgreSQL at the same time. Each run deletes and creates the database `taskboard_browser`.

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Type check | `npm run typecheck` | by hand, before a merge | type errors in the source, the tests and the configuration files | nothing |
| API tests | `npm run test:api` | by hand, before a merge | wrong rules, access, order and errors, database failures, start and stop of the server | a proxy makes the database faults, SQL adds the members |
| Browser tests | `npm run test:browser` | by hand, before a merge | wrong screens, dragging, and messages after a failed request | emulated phone; some tests use a fake clock or answer requests in place of the server |

`npm run test:browser` builds the app first. It runs each test in desktop Chrome and on an emulated Pixel 7. The desktop run skips the touch tests.

## Coverage

| Part | API tests | Browser tests | By hand | Not covered |
| ---- | --------- | ------------- | ------- | ----------- |
| Browser app | | sign-up, boards, lists, cards, drag by mouse, touch and keyboard, loading, empty and error states, unsaved text, unknown save results, long words | layout with long words | browsers other than Chromium, a real phone, screen readers, a server error other than 503 |
| Server | security headers, JSON only, size limits, database down, slow or cut, time limits, two starts, `PORT`, `SIGTERM` | built app starts and serves the screens | | `SIGINT`, a stop during a request, many users, a 500 error, a new migration on a database with data |
| Accounts | sign-up, used email, same email at the same time, input errors, session cookie, `GET /api/me` | sign-up and its errors | | that the database holds only hashes of passwords and session tokens |
| Boards | member access, 401 and 404, new boards, lists and cards, card moves, changes at the same time, one snapshot for a read | boards, lists, cards and moves | | a board with many lists or cards |

## Manual checks

### Layout with long words

When: a change to `src/web/styles.css` or to the structure of a screen.

1. Run `npm run build`, then `npm start` with `DATABASE_URL` set to an empty database.
2. Sign up with a name of more than 60 characters without spaces.
3. Create a board, a list and a card. Give each a name of the same kind.
4. Open "My boards" and the board in a wide window, then in a window about 375 pixels wide. You can use the device mode of the browser.
5. Look at each screen, or at a screenshot of it. The long words must break inside their boxes. No text can overlap or be cut off. The page must not scroll sideways, but the lists on a board can.
