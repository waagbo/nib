# Testing

Before a merge, run `npm test` and `npm run test:e2e`; everything has to pass. Nothing runs them automatically.

![Testing](testing/testing.drawio.svg)

Both test types need PostgreSQL 16 and a role that may create databases. They use the server in `DATABASE_URL` (or `postgres://taskboard:taskboard@localhost:5432/taskboard`), but drop and create their own databases, named after it with `_test` and `_e2e`. On a new machine, run `npx playwright install chromium` once. The browser tests need Node.js 22.18 or newer.

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Type check | `npm run typecheck` | by hand, and in every build | type mistakes | nothing |
| API tests | `npm test` | by hand, before a merge | wrong answers, access, order, limits, requests at once | the network: requests are handed to the app in memory |
| Browser tests | `npm run test:e2e` (builds first) | by hand, before a merge | screens, drag and drop, touch, the security policy, the built app | the phone: desktop Chromium with a phone's size and touch; addresses of visitors |

## Coverage

| Part | API tests | Browser tests | By hand | Not covered |
| ---- | --------- | ------------- | ------- | ----------- |
| Accounts | sign-up, login, logout, expiry, limits, cookie flags, what is stored | sign-up, login, logout, expired login keeps unsaved text and shows no other message | | limits running out after their time window; a different person logging in on an expired screen |
| Boards | who may do what, members, validation, order, moves, deletes, changes at once | boards, lists, cards, inviting, leaving, deleted by someone else, overdue | | an owner removing a member on screen |
| Web server | JSON only, error answers, headers, forwarded addresses | screens load under the security policy, header on a narrow phone | | real HTTPS behind a host's proxy; stopping the server |
| Browser app | | mouse, keyboard and touch drag, drops between and below cards, arrow keys across lists, swipe, edge scrolling, unsaved text, typing while adding, Escape while saving, failed first load of a board | On a real phone | Safari and Firefox; a failed change other than a deletion; failed first load of My boards |
| Database | migrating again keeps the data | starts on an empty database | | upgrading from an older schema (there is only one); the database going away |

## Manual checks

### On a real phone

When: drag and drop, scrolling or the layout changes, and before a release.

1. Open a board with four lists on an iPhone and on an Android phone.
2. Swipe across a card. The board scrolls and the card stays.
3. Press and hold a card. It lifts, and no menu or text selection appears.
4. Hold it at the right edge. The lists scroll slowly enough to stop at the one you want.
5. Drop it, reload, and find it there.
