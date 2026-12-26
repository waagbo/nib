# Testing

Before a merge, run `npm run typecheck`, `npm test` and `npm run test:e2e`. All three must pass.

The tests need `DATABASE_URL` with a role that has `CREATE` on the database. Each test file, and the browser test run, uses its own schema and removes it at the end. Before the first browser test, run `npx playwright install chromium`.

## Test types

| Type | Command | Runs | Finds | Not real |
| ---- | ------- | ---- | ----- | -------- |
| API test (Vitest) | `npm test` | By hand | Errors in rules, access checks, limits, card order and server start | The network between a browser and the server |
| Browser test (Playwright) | `npm run test:e2e` | By hand | Errors in the built app, such as a drag that does not save | Nothing |

## Coverage

| Part | API test | Browser test | Not tested |
| ---- | -------- | ------------ | ---------- |
| Accounts | Sign-up, password and email rules, session cookie, stored hashes, 401 | Sign-up | `Secure` cookie over HTTPS |
| Boards | Boards of a user, lists, cards, card moves, moves at the same time, length limits, 404 for a person who is not a member | Make a board, lists and a card, drag a card to another list, reload | Browsers other than Chromium |
| Web app | | The drag to another list | A drag in the same list, a drop outside a list, a failed move, fast moves one after the other |
| Server | Start, tables made one time, data kept, details hidden in a 500 | `npm run build` and `npm start` | |
