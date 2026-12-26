# Testing

Before a merge, run `npm run typecheck` and `npm test`. Both must pass. Nothing runs them automatically.

Both test types need a PostgreSQL server where they may create databases, named by `TEST_DATABASE_URL`. The [README](../README.md#test-it) has the setup.

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| API (Vitest) | `npm run test:api`, one file: `npx vitest run tests/api/boards.test.ts` | by hand | permissions, validation, order, transactions, sessions | no network: the server is called in-process. PostgreSQL is real. |
| Browser (Playwright) | `npm run test:e2e`, one file: `npx playwright test drag` | by hand | drag and drop, the screens' use of the API, that build and start work | the phone is desktop Chromium at phone size with emulated touch. Some failures are faked in the browser. |

## Coverage

| Part | API | Browser | By hand | Not covered |
| ---- | --- | ------- | ------- | ----------- |
| Accounts | sign-up, login, logout, input limits, password and session hashing, session expiry, cookie flags, failed-login limit, form errors in words | sign up, log out and in, ended session, failed logout and `/api/me` | | removal of old failed-login counts from memory; the `İ` spelling test needs a database locale that folds `İ` to `i` |
| Boards | rename, move and delete lists, owner renames and deletes a board, changes queued behind a deletion or removal, invite, remove and leave, owner-only checks (403), a removal racing a change, unassigning, card edit and delete, assignee must be a member (also during a removal), field limits and dates, create and list, membership (404 and 401), lists and cards placed last, moves, simultaneous adds and moves, bad input | create, add lists and cards, outsider sees nothing, board load and add failures, reload after a 404 (faked), rename, move and delete lists and boards with confirmation, typed text kept when the target is gone, lost answers, members panel: invite, remove, leave and their failures, card dialog: every field, delete with confirmation, only changed fields sent, overdue by time zone and over midnight, failed saves keep the text, click or tap versus drag, keyboard open | | removing, leaving or deleting a card while a move is queued; typed text when the session ends during a save; two browsers reordering lists at once; keyboard focus after a rename or move; a list deleted under a card being dragged; ignoring case for non-ASCII invite emails; whether the simultaneous tests fail without the board lock |
| Web app | | phone layout: lists get most of the screen, the board menu and the sizes it appears at, a failure shows after the menu is closed; member order as on the server; drag within and across lists, desktop and phone size; swipe scrolls; failed and queued moves | drag and scroll on a real phone | Safari and iOS (date fields too), a list moving during a touch drag, the list and board controls on a real phone, tap to open, the date picker and the back gesture on a real phone, scrolling a list into view while dragging, keyboard dragging, a move made while a reload is on its way, components on their own, the capital letter on alerts, where the card dialog sits on a phone |
| Server start | internal errors, two servers preparing one database at once | build, start, default port, second start | | reaching the app from another device |

## Manual checks

### Look and phone use

When: a screen's styles or layout change. On a real phone, with the app run as in the check below.

1. Look through log in and sign up, My boards, a board with its board menu and a list menu, and an open card. Nothing may overlap, be cut off or need sideways scrolling, apart from the board's lists.
2. Turn the phone sideways on a board. The lists must still be usable, with members and board actions under ☰.
3. Tap a card. It must open without the keyboard. Pick a due date with the phone's date picker.
4. Tap the description. With the keyboard up, the field typed in and the Save button must be reachable.
5. Press the back gesture with a card open. The card must close and the board stay.

### Drag and scroll on a real phone

When: the board screen or dnd-kit changes.

1. Run the app as the README says, and open `http://<computer's address>:3000` on a phone on the same network.
2. Sign up, make a board with three lists, and add enough cards to one list that the screen must scroll.
3. Swipe up, down and sideways, starting on a card. The board must scroll and no card may move.
4. Press and hold a card, drag it to another list and let go. Reload: it must still be there.
