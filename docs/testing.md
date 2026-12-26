# Testing

Before a merge, run `npm test`. The type check and all tests must pass.

Set `TEST_DATABASE_URL` to a PostgreSQL database that the tests can write to. Its role must have the right to create databases. The tests do not start without this variable. Playwright needs its Chromium browser and the ports 3187 and 3188. The browser tests run with `TRUST_PROXY=1`, and each test has its own visitor address.

`tests/e2e/phone.spec.ts` uses the phone emulation of Chromium, with touch events from the browser. It is not a real phone.

![Testing](testing/testing.drawio.svg)

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Type check | `npm run typecheck` | by hand, before a merge | wrong types | nothing |
| API tests | `npm run test:api` | by hand, before a merge | wrong access rules, order, validation and database failures | a TCP proxy cuts or delays the database connection |
| Browser tests | `npm run test:e2e` (builds first) | by hand, before a merge | broken flows, drag and drop, screens on failure, server start | some tests fake failed or slow answers |

`tests/api/slow-requests.test.ts` waits for the real time limits, thus it takes approximately 16 seconds.

## Coverage

| Part | API tests | Browser tests | By hand | Not covered |
| ---- | --------- | ------------- | ------- | ----------- |
| API | input checks and their limits, 401, slow request bodies, rate limits, body limit, 415, Content Security Policy, forwarded address | | | the answer 500 for an unknown error, the limit of keys that a rate limit keeps, a real HTTPS proxy and the nginx example in `README.md` |
| Accounts | sign up, log in, log out, session expiry after 30 days | logging out and in again | | |
| Boards | create, add, move, order without gaps, concurrent changes, non-members get 404, add, remove and leave, owner-only actions, edit and delete cards, assignee, rename and delete boards, rename, move and delete lists, caps | a board of a different user, sharing a board, removal while the user is on it, the card and rename dialogs, unsaved text, overdue mark, keyboard focus on list buttons, things that someone else deleted | | one consistent read of a board, the same board opened again before a slow leave ends |
| Database | down at startup or later, slow, cut during a change, recreated empty | tables on an empty database, data after a restart | | two servers that prepare the tables at the same time, the limit for an idle transaction, only some tables lost |
| Web app | | drag and drop (mouse and keyboard), limit and cap messages, `TRUST_PROXY`, loading, retry, failed creates and moves, ended session, on a narrow screen: tap sizes, no keyboard when a card opens, lists that scroll sideways, swipe, press-and-hold drag under the Content Security Policy, compact controls with a mouse, scroll speed of the lists during a drag, the header on a narrow screen with long names and an error | touch drag and date field on a real phone, the look | duplicate after a lost answer, cancel of a drag, no drag during a save, other browsers than Chromium, the 250 ms and 5 px limits of a touch drag, scroll speed on a screen faster than 60 Hz, computers with a touch screen, real phones (the manual check below was not run yet) |

## Manual checks

To get to the app from a phone, start it on a computer with `npm run build` and `npm start`. Set `DATABASE_URL` first. Connect the phone to the same network, and open `http://<address of the computer>:3000`.

### Touch drag and date field on a real phone

When: a change to drag and drop, to the card dialog or to `src/web/styles.css`.

1. Make a board with three lists, and add some cards.
2. Swipe across a card. The lists must scroll, and the card must not move.
3. Press and hold a card, then drag it to another list. The card must stay there after a reload. No text selection and no menu must show.
4. Press and hold a card in the first list, and hold it at the edge of the screen. Stop at a list that was off the screen, and drop the card there.
5. Tap a card. The keyboard must not show.
6. Set the due date, and save. The card must show the date.
7. Open the card again, tap "Clear date", and save. The card must show no date.

### The look

When: a change to `src/web/styles.css` or to the layout of a screen.

1. Look at the log-in screen, My boards, a board and a card, on a phone and on a computer.
2. Each screen must look tidy and pleasant, with no overlap and no cut text.

