# Testing

Before a merge, run `npm run typecheck`, `npm test` and `npm run test:browser`. All three must pass. The repository has no CI, so a person or an agent runs them.

## Setup

- You need Node.js 22.18 or later, PostgreSQL and Google Chrome.
- Set `DATABASE_URL`. The tests use a database with the same name and the suffix `_test`.
- To use a different test database, set `TEST_DATABASE_URL`.
- The tests delete the test database and make it again. The database role must have the permission to do this.
- The browser tests use port 3100.

## Test types

| Type | Command | Runs | Finds | Not real |
| ---- | ------- | ---- | ----- | -------- |
| API | `npm test` | by hand | wrong answers, access mistakes, order mistakes | the network, the clock, the TLS socket |
| Browser | `npm run test:browser` | by hand | screen and drag and drop mistakes | some failed answers of the server |

The browser command builds the app first. To run one API test file, run `npx vitest run <file>`.

## Coverage

| Part | API | Browser | By hand | Not tested |
| ---- | --- | ------- | ------- | ---------- |
| Accounts | sign-up, login, logout, session end, cookie flags, limit for failed logins, input limits, stored hashes | sign-up, login, logout, ended session | | removal of old sessions from the database (the server does not remove them) |
| Boards | create and open, add Lists and Cards, edit, move and delete Cards, moves and deletions at the same time, access check, input limits, invite, remove and leave, Owner-only actions, Assignees, removal at the same time as a change, rename and delete Boards and Lists, move Lists, changes of Lists at the same time | add and open, rename and delete Boards and Lists, move Lists, confirmation before a deletion, failed change of a List or a Board, invite, remove, leave, assign, Members with the same name, failed removal, ended session | | a large Board |
| Web app | | drag with mouse and keyboard, reload, quick moves, failed move, failed add, canceled drag, open, edit and delete a Card, failed save, no open after a drag, passed due dates in two time zones, field limits | | touch (drag and open), phone width, browsers other than Chrome, the start distance of a mouse drag, due date marks on a Board that stays open after midnight, changes by a different Member before a reload, except a refused Assignee and the deletion of a List, a Card that a different Member adds while the screen asks about a List deletion, keyboard focus after a List move |
| Server start | existing tables keep their data | start on an empty database | install, build and start, default port | the message for a missing `DATABASE_URL` |

## Manual checks

### Install, build and start

When: a change to `package.json`, the build or the start of the server.

1. Clone the repository into an empty folder.
2. Set `DATABASE_URL` to an empty database. Do not set `PORT`.
3. Run `npm install`, `npm run build` and `npm start`.
4. Open `http://localhost:3000`. You must see the login screen.
