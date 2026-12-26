# Testing

Before a merge, run `npm run typecheck`, `npm test` and `npm run test:e2e`. All must pass. No CI runs them.

The tests need `DATABASE_URL`, with a user who can create databases. They create their own databases, drop them after the run, and leave the data in `DATABASE_URL` alone. The browser tests use port 3100, or the port in `E2E_PORT`.

![Testing](testing/testing.drawio.svg)

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Unit and API | `npm test` | by hand | wrong rules, access, data and connection failures | the clock in the login tests, a TCP proxy between app and database |
| Browser | `npm run test:e2e` | by hand | wrong screens, on a desktop and a phone-sized screen in Chromium | failed and slow requests, touch input |
| Type check | `npm run typecheck` | by hand | type errors | nothing |

## Coverage

| Part | Unit and API | Browser | By hand | Not covered |
| ---- | ------------ | ------- | ------- | ----------- |
| Accounts | input limits, login, logout, 30-day sessions, login limit, a signup that loses the database | signup, login, logout, wrong password, ended session | | the login limit across two servers |
| Boards | members, owner rights, 404 for others, limits, order, changes at the same time | rename, delete, invite, leave, removed member, lists, cards | | many cards on one board, speed |
| HTTP server | security headers, cross-site refusal, bad bodies and addresses, start and stop | blocked content (CSP) on each test page | | stop with requests in progress, the default port 3000 |
| Database access | lost, silent and cut connections, two servers that start together | | | a failed migration, a full disk |
| Web app | the rule for a passed due date | drag, keyboard, swipe, unsaved text (also at reload or tab close), failed and slow requests, late answers, loading and empty screens | a real phone | Firefox, Safari, screen readers, time zones in the browser |

## Manual checks

### Touch on a real phone

When: before a release that changes the board screen or dragging.

1. Open a board with three lists on a phone.
2. Swipe sideways, and start on a card. The lists must move, and no card must move or open.
3. Press and hold a card, then drag it to the next list. The card must stay there after a reload.
4. Tap a card. The card must open.
