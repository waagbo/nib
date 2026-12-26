# Testing

Run `npm test` before a merge. The type check, the API tests and the browser tests must pass.

![Testing](testing/testing.drawio.svg)

The tests need PostgreSQL. They use `TEST_DATABASE_URL`, or else `DATABASE_URL`, and remove their schemas afterwards. Before the first browser test, run `npx playwright install chromium`.

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Type check | `npm run typecheck` | by hand | type errors | nothing |
| API | `npm run test:api` | by hand | errors in rules, access, order and database failures | a TCP proxy breaks the database connection, the test moves the clock, a header gives the client address |
| Browser | `npm run test:browser` | by hand, on desktop and a phone-sized touch screen | errors in screens and drag and drop | a phone, some server answers, client addresses (the server runs with `TRUST_PROXY`) |

## Coverage

| Part | API | Browser | By hand | Not covered |
| ---- | --- | ------- | ------- | ----------- |
| Users | sign-up, login, logout, input limits, session cookie, expired session, `TRUST_PROXY` cookie and client address, limits on attempts and their time windows, memory of the counter (called directly) | sign-up, login, logout, failed requests, long password, too many logins or sign-ups | | removal of expired sessions, attempts on many emails from one address, many IPv6 addresses of one client, a real reverse proxy |
| Boards | create, read, add, move, rename, delete, card edit and input limits, invite, remove, leave, assignee, changes by a removed user, list order, member and owner checks, simultaneous changes | create, add, rename, delete, card view and its URL, unsaved card text, due dates and time zones, Back button, members, assignee, what a removed user sees, delete questions, things deleted elsewhere, reload on return to the tab | | very large boards, a list that a tab-return reload removes while the user types its new name, the back gesture of a phone, the look of the card view and the overdue mark |
| HTTP API | 401, other origins, body type | | | a body over the size limit |
| Web app | | loading, empty and failed states, typed text, failed and slow moves, expired session, on a 390 px screen: no sideways scroll of the page, first list in view with 10 members, last member within reach | colors, spacing and phone layout, the dots on a list name | closing the page with moves not yet sent, other browsers than Chromium, sideways scroll on the login and sign-up screens or with long names in messages, a real phone |
| Drag and drop | | cards and lists by mouse, touch and keyboard, swipe to scroll, scroll speed at the screen edge, drop below a short list, no move from the gap beside it (mouse) | | a real phone (the manual check below was skipped), scroll speed at the top and bottom edges, and at any edge on desktop |
| PostgreSQL | down at start, dropped, stalled, slow query, error, failed deletion of a board, list or card, failed removal of a member, second start | | start of the built server | a lost answer to `COMMIT` |
| Server process | | start of the built server | `PORT` not set | `SIGINT` and `SIGTERM` |

## Manual checks

### Drag and drop on a real phone

When: a change to drag and drop or to the board layout.

1. On a computer on the same network as the phone, run `npm install` and `npm run build`.
2. Run `DATABASE_URL=<address> npm start`.
3. On the phone, open `http://<IP address of the computer>:3000`.
4. Sign up. Make a board with three lists and sufficient cards to scroll.
5. Swipe across the cards, sideways and up. The screen must scroll, and no card must move.
6. Press and hold a card until it lifts. Drag it to a different place in the list.
7. Drag a card to a list that is off the screen. Hold it near the edge. The lists must scroll, and you must be able to stop on the list.
8. Swipe across the name of a list. The lists must scroll, and no list must move.
9. Press and hold the name of a list until it lifts. Drag it to a different place.
10. Reload the page. The cards and lists must be where you put them.

### Look of the screens

When: a change to colors, spacing or layout.

1. Run `npm install` and `npm run build`.
2. Run `DATABASE_URL=<address> npm start`.
3. On a computer, open `http://localhost:3000`.
4. Look at these screens: log in, sign up, My boards, a board and a card. Each screen must be tidy and easy to use.
5. Make sure that each list name shows that you can drag it.
6. On a phone on the same network, open `http://<IP address of the computer>:3000`. Do step 4 again.

### Start of the built server

When: a change to the start of the server.

1. Run `npm run build`.
2. Run `DATABASE_URL=<address> npm start` without `PORT`. Open `http://localhost:3000`. The app must show.
3. Stop the server with Ctrl+C, then start it again. It must start on the prepared database.
