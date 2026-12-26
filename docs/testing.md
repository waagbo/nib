# Testing

Before a merge, `npm run typecheck` and `npm test` must pass. Both test types need `DATABASE_URL` to point at a running PostgreSQL. Each run works in a schema of its own (`taskboard_test_*`) and drops it afterwards.

On a new machine, run `npm install` and `npx playwright install --with-deps chromium` first.

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| API (Vitest) | `npm run test:api`; one file: `npx vitest run tests/api/move.test.ts` | by hand | rules, permissions, ordering, input edges | the network: requests are injected into the server |
| Browser (Playwright) | `npm run test:e2e`; needs ports 3000, 3100 and 3101 free | by hand | dragging, the screens, phone width and touch, the built app and its startup settings | failed or held requests, where a test forces one; the browser's clock and time zone, for overdue cards; the phone, by Chromium's emulation of its screen and touch input (`tests/e2e/touch.ts`) |

## Coverage

| Part | API | Browser | By hand | Not covered |
| ---- | --- | ------- | ------- | ----------- |
| Web app | | dragging, reload after a failure, retry, log in, sign up, log out, return to log in on 401, invite, remove, leave, losing access, the card dialog, overdue marking, form length limits, renaming and deleting boards and lists, confirming deletions, dragging lists, focus after renaming and confirming, a board or list deleted elsewhere, phone width and held sideways, dragging cards and lists by touch, swiping to scroll, tapping through the board actions, finger-sized controls | looks, dragging and scrolling on a real phone | a move still animating at log out, iOS and Safari, how fast dragging scrolls at an edge, keyboard dragging of cards and lists, Enter during a keyboard drag, browsers other than Chromium |
| Server | error answers, hidden 500s, body limit, serving the web app, preparing tables | `PORT`, `DATABASE_URL`, rate limit and proxy settings, `npm start` | | database going away, a failing migration |
| Accounts | sign-up, login, logout, expiry, rate limits, forwarded addresses, name, email and password limits, `Secure` cookie | cookie in production and development | | memory use of the rate limit counters |
| Boards | who sees what, invite, remove, leave, owner-only actions, adding, editing, moving, deleting, assigning, unassigning on removal, length limits, ids, renaming and deleting boards, renaming, reordering and deleting lists, changes at the same moment, removal or board deletion during a change | a move, edit, delete, rename and list reorder that survive a reload | | emoji at a form's length limit, very large boards and member lists |

## Manual checks

### The screens look tidy and are pleasant to use

When: a change to a screen.

1. Run `npm install`, `npm run build` and `npm start` with `DATABASE_URL` set, and open http://localhost:3000.
2. Sign up, make a board, add two lists and a few cards, drag a card within its list and to the other list, drag a list by its name, rename the board and a list, and start deleting a list and then cancel.
3. Pass: the sign-up, My boards and Board screens are aligned and readable, controls are easy to find, dragging shows where the card or list will land, and the confirmation says what will be lost.

### Dragging and scrolling on a phone do not get in each other's way

When: a change to the board's layout or to drag and drop.

1. Run `npm install`, `npm run build` and `npm start` with `DATABASE_URL` set, and without `NODE_ENV=production`, on a computer on the same network as the phone. Open `http://<the computer's address>:3000` on the phone.
2. Sign up, make a board with three lists, and add a dozen cards to the first.
3. Swipe up and down, and sideways, starting on cards, on list names and between them.
4. Hold a card until it lifts, then drag it down the long list, and to the third list by holding it near the edge of the screen. Do the same with a list, by its name.
5. Turn the phone sideways and repeat steps 3 and 4.
6. Pass: a swipe always scrolls and moves nothing, a held card or list lifts without selecting text or opening a menu, and edge scrolling is slow enough to stop where you want.
