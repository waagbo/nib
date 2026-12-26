# Testing

Before a merge, `npm run typecheck` and `npm test` must pass. Both test types need `DATABASE_URL` to point at a running PostgreSQL. Each run works in a schema of its own (`taskboard_test_*`) and drops it afterwards.

On a new machine, run `npm install` and `npx playwright install --with-deps chromium` first.

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| API (Vitest) | `npm run test:api`; one file: `npx vitest run tests/api/move.test.ts` | by hand | rules, permissions, ordering, input edges | the network: requests are injected into the server |
| Browser (Playwright) | `npm run test:e2e`; needs ports 3000, 3100 and 3101 free | by hand | dragging, the screens, the built app and its startup settings | failed requests, where a test forces one |

## Coverage

| Part | API | Browser | By hand | Not covered |
| ---- | --- | ------- | ------- | ----------- |
| Web app | | dragging, reload after a failure, retry, refused sign-up, return to sign-up on 401 | looks | My boards failing to load, phone width, touch, keyboard dragging, browsers other than Chromium |
| Server | error answers, hidden 500s, body limit, serving the web app, preparing tables | `PORT`, `DATABASE_URL`, `npm start` | | database going away, a failing migration |
| Accounts | sign-up, email and password limits, `Secure` cookie | cookie in production and development | | session expiry and rate limits (not built) |
| Boards | who sees what, adding, moving, ids, changes at the same moment | a move that survives a reload | | a second member (no invites yet), very large boards |

## Manual checks

### The screens look tidy and are pleasant to use

When: a change to a screen.

1. Run `npm install`, `npm run build` and `npm start` with `DATABASE_URL` set, and open http://localhost:3000.
2. Sign up, make a board, add two lists and a few cards, and drag a card within its list and to the other list.
3. Pass: the sign-up, My boards and Board screens are aligned and readable, controls are easy to find, and dragging shows where the card will land.
