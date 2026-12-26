# Testing

Before a merge, run `npm run typecheck`, `npm test` and `npm run test:e2e`. All three must pass.

The tests need `DATABASE_URL` with a role that has `CREATE` on the database. Each test file, and the browser test run, uses its own schema and removes it at the end. Some tests read `pg_stat_activity`, so the role must see its own connections there. Before the first browser test, run `npx playwright install chromium`.

## Test types

| Type | Command | Runs | Finds | Not real |
| ---- | ------- | ---- | ----- | -------- |
| API test (Vitest) | `npm test` | By hand | Errors in rules, access checks, limits, card order and server start | The network between a browser and the server |
| Browser test (Playwright) | `npm run test:e2e` | By hand | Errors in the built app, such as a drag that does not save | Nothing |

## Coverage

| Part | API test | Browser test | Not tested |
| ---- | -------- | ------------ | ---------- |
| Accounts | Sign-up, login, logout, password and email rules, session cookie and expiry, stored hashes, limit on failed logins, `TRUST_PROXY`, `Secure` cookie, 401 | Sign-up, logout, login, failed logout, server reads `TRUST_PROXY` | A real HTTPS proxy, a chain of proxies, a browser that closes and opens again, login timing |
| Boards | Boards of a user, lists, cards, card details, deletion of cards, due dates, card moves, moves at the same time, length limits, 404 for a person who is not a member, invite, remove, leave, assigned member, access of each role to each board route, removal at the same time as other requests, rename, reorder and delete of boards and lists, requests that wait during a deletion | Make a board, lists and a card, drag a card to another list, reload, open and change a card, overdue mark in two time zones, delete a card, click and drag, invite, assign, remove, leave, failed removal and leave, rename, move and delete of lists, rename and delete of boards, deletion while card moves wait | Browsers other than Chromium, the look of the overdue mark, a partly typed date, the exact drag distance that stops a click, a removal between the steps of a board read, a tab that closes while moves wait, keyboard focus after a list move |
| Web app | | The drag to another list | A drop outside a list, a failed move, fast moves one after the other |
| Server | Start, tables made one time, data kept, details hidden in a 500 | `npm run build` and `npm start` | |
