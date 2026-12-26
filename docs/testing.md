# Testing

Before a merge, run `npm test` with `TEST_DATABASE_URL` set. The type check, the build and all tests must pass.

![Testing](testing/testing.drawio.svg)

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Type check | `npm run typecheck` | by hand, and in `npm run build` | wrong types | nothing |
| API tests | `npm run test:api` | by hand | wrong answers, lost or half-done data, start-up errors | a proxy breaks or abandons the database connection, some tests change rows or add triggers |
| Screen tests | `npm run test:e2e` | by hand | wrong screens, drag, keyboard and phone use | some tests fake a failed or slow answer |

`npm test` runs `npm run build`, then the API tests, then the screen tests. If you run one test type alone, run `npm run build` first. The tests of the server process and the screen tests use the built app.

The tests use the database in `TEST_DATABASE_URL`. They stop if it is the same as `DATABASE_URL`. No CI service runs them.

## Coverage

| Part | API tests | Screen tests | By hand | Not covered |
| ---- | --------- | ------------ | ------- | ----------- |
| Screens | | the first path, card edits, due dates, moves, typed text, unsent changes, two people renaming, focus, ended login, removed user, loading and failure | real phone, screen reader | Firefox and Safari, very large boards |
| Web server | headers, broken addresses, JSON bodies only, start and stop, settings | | | HTTPS behind a real proxy |
| Accounts | sign-up, login, logout, limits, lockout, cookie, 30 days | wrong password, log out | | many sign-ups from one source |
| Boards | roles, not found, text limits, positions, changes at the same time | invite, remove, leave, delete | | many users on one board |
| Database access | lost or silent database, a change cut off, a lock that waits, a server that vanishes during a change | | restart of PostgreSQL | a lost answer to `COMMIT`, a table change that fails |

## Manual checks

### Touch on a real phone

When: a change to drag and drop or to the board layout.

1. Open a board with three lists on a phone.
2. Swipe across the cards. The board must scroll sideways, and no card must move.
3. Press and hold a card, then drag it to another list. The card must move there.
4. Press and hold a list name, then drag the list. The list must move.

### Screen reader

When: a change to moving or to dialogs.

1. Start a screen reader and open a board.
2. Go to "Move card", press Enter, then press an arrow key. The screen reader must say the new list and position.
3. Open a card, then press Escape. The screen reader must say the name of the card again.

### Database restart

When: a change to `db.ts`.

1. Start the app, log in, and stop PostgreSQL.
2. Open a board. A message that the database is unavailable must show in less than 10 seconds.
3. Start PostgreSQL and select "Try again". The board must show, without a restart of the app.
