# Testing

Before a merge, run `npm test`. The type check and all tests must pass.

Set `TEST_DATABASE_URL` to a PostgreSQL database that the tests can write to. Its role must have the right to create databases. The tests do not start without this variable. Playwright needs its Chromium browser and the ports 3187 and 3188. The browser tests run with `TRUST_PROXY=1`, and each test has its own visitor address.

![Testing](testing/testing.drawio.svg)

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Type check | `npm run typecheck` | by hand, before a merge | wrong types | nothing |
| API tests | `npm run test:api` | by hand, before a merge | wrong access rules, order, validation and database failures | a TCP proxy cuts or delays the database connection |
| Browser tests | `npm run test:e2e` (builds first) | by hand, before a merge | broken flows, drag and drop, screens on failure, server start | some tests fake failed or slow answers |

`tests/api/slow-requests.test.ts` waits for the real time limits, thus it takes approximately 16 seconds.

## Coverage

| Part | API tests | Browser tests | Not covered |
| ---- | --------- | ------------- | ----------- |
| API | input checks and their limits, 401, slow request bodies, rate limits, body limit, 415, Content Security Policy, forwarded address | | the answer 500 for an unknown error, the limit of keys that a rate limit keeps, a real HTTPS proxy and the nginx example in `README.md` |
| Accounts | sign up, log in, log out, session expiry after 30 days | logging out and in again | |
| Boards | create, add, move, order without gaps, concurrent changes, non-members get 404, add, remove and leave, owner-only actions, edit and delete cards, assignee, rename and delete boards, rename, move and delete lists, caps | a board of a different user, sharing a board, removal while the user is on it, the card and rename dialogs, unsaved text, overdue mark, keyboard focus on list buttons, things that someone else deleted | one consistent read of a board, the same board opened again before a slow leave ends |
| Database | down at startup or later, slow, cut during a change, recreated empty | tables on an empty database, data after a restart | two servers that prepare the tables at the same time, the limit for an idle transaction, only some tables lost |
| Web app | | drag and drop (mouse and keyboard), limit and cap messages, `TRUST_PROXY`, loading, retry, failed creates and moves, ended session | duplicate after a lost answer, touch drag, cancel of a drag, no drag during a save, other browsers than Chromium, phones, the layout by eye |
