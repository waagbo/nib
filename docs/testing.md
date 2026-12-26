# Testing

Run `npm test` before a merge. It type-checks, builds, and runs both test types, and all of it must pass. Nothing runs it automatically.

The tests need PostgreSQL 16 in `TEST_DATABASE_URL`, or else `DATABASE_URL`, with a user that may create schemas. They work in schemas of their own, named `test_…`, and remove them afterwards. Before the first browser test, run `npx playwright install chromium`.

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| API | `npm run test:api` | by hand | wrong answers, access holes, positions out of order, changes that collide | the network (requests are injected), the clock for the limits |
| Browser | `npm run test:e2e` | by hand | what a person sees and does, on a desktop and on an emulated phone | the phone and its touches (Chromium), the date in the overdue test, the visitor's address |

## Coverage

| Part | API | Browser | By hand | Not covered |
| ---- | --- | ------- | ------- | ----------- |
| Accounts | sign-up, login, logout, 30-day expiry, cookie flags, hashing, both limits, other spellings of an email | sign-up, wrong password, logout, expired login | cookie on the real host | two sign-ups with one email at once, `TRUST_PROXY` itself |
| Board access | 401, 404, 403, what members may do | owner buttons hidden from members | | |
| Boards API | boards, members, lists, cards, limits on text and dates, moves, changes at the same time, JSON only | | | a database that stops answering |
| Web app | | drag with mouse, keyboard and touch, editing, confirmations, unsaved text, overdue, deleted by someone else (also when leaving or deleting a board), a member removed while their card is open, a save that finishes late, old messages cleared, narrow header | a real phone | Firefox and Safari, a server that cannot be reached, several quick changes in a row, midnight passing on an open page, screen readers, someone else logging in after an expired login |
| PostgreSQL | tables made on an empty schema, and left alone the second time | | | upgrading a database that has data, two servers starting at once |

## Manual checks

### A real phone

When: before a release that changes the board screen or drag and drop. Use an iPhone and an Android phone, on a board with five lists and enough cards in one to scroll.

1. Swipe sideways and up and down, starting on a card. The board and the list scroll, and no card lifts.
2. Press and hold a card. It lifts, and no menu or text selection appears.
3. Hold it at the right edge. The lists scroll slowly enough to stop at the one you want.
4. Drop it, and reload. It is where you dropped it.
5. Look at the header. "Log out" is on the same row as "Taskboard".

### The hosted app

When: after the first deployment, and after the host or its proxy changes.

1. Log in over HTTPS and look at the `session` cookie in the browser's developer tools. It is marked `HttpOnly`, `Secure` and `SameSite=Lax`.
2. Fail to log in 10 times with one email. The next try says there were too many.
3. From another network, log in with that email. It works, which shows that `TRUST_PROXY` is right.
4. From that other network, add a made-up `X-Forwarded-For` header to more failed logins. After 10 they are still refused.
