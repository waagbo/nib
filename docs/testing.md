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
| Boards | create and open, add Lists and Cards, edit, move and delete Cards, moves and deletions at the same time, access check, input limits, invite, remove and leave, Owner-only actions, Assignees, removal at the same time as a change, rename and delete Boards and Lists, move Lists, changes of Lists at the same time | add and open, rename and delete Boards and Lists, move Lists, confirmation before the deletion of a Card, List or Board, the removal of a Member and leaving, failed change of a List or a Board, invite, remove, leave, assign, Members with the same name, failed removal, ended session | | a large Board |
| Web app | | drag with mouse and keyboard, reload, quick moves, failed move, failed add, canceled drag, open, edit and delete a Card, failed save, no open after a drag, passed due dates in two time zones, field limits, keyboard focus after a List move; with an emulated phone of 375 by 667 pixels: no sideways scroll, size of controls, tap, swipe, long press, the open Card, the first screen of a Board | drag and drop on a real phone | a real touch screen in the automatic tests, a phone in landscape, the exact limits of the long press (250 ms and 5 pixels), browsers other than Chrome, the start distance of a mouse drag, due date marks on a Board that stays open after midnight, changes by a different Member before a reload, except a refused Assignee and the deletion of a List, a Card that a different Member adds while the screen asks about a List deletion |
| Server start | existing tables keep their data | start on an empty database | install, build and start, default port | the message for a missing `DATABASE_URL` |

## Manual checks

### Install, build and start

When: a change to `package.json`, the build or the start of the server.

1. Clone the repository into an empty folder.
2. Set `DATABASE_URL` to an empty database. Do not set `PORT`.
3. Run `npm install`, `npm run build` and `npm start`.
4. Open `http://localhost:3000`. You must see the login screen.

### Drag and drop on a real phone

Nobody did this check yet. It was skipped for slice 5, and only the tests with touch emulation passed.

When: a change to drag and drop, to the touch styles or to the layout of the Board.

1. Start the app on a computer, as the README tells you.
2. Connect the phone to the same network as the computer.
3. On the phone, open `http://<address of the computer>:3000`.
4. Make a Board with two Lists, and add more Cards than the screen can show to one List.
5. Swipe up, down and sideways, and start each swipe on a Card. The screen must scroll, and no Card must move.
6. Tap a Card. It must open, and it must fit on the screen.
7. Press a Card for a moment, and drag it to the other List. No text selection or menu must show.
8. Press a Card, and drag it to a different position in its List.
9. Load the page again. The order must stay.
