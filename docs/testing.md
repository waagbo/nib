# Testing

Before a merge, `npm run typecheck`, `npm test` and `npm run test:e2e` all have to pass. Nothing runs them for you.

![Testing](testing/testing.drawio.svg)

Both test types need an empty PostgreSQL 16 database of their own. They add data and leave it there. The address is
read from `TEST_DATABASE_URL`, and is `postgres://postgres@127.0.0.1:5432/taskboard_test` when not set. Run
`npx playwright install chromium` once before the first browser test.

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Type check | `npm run typecheck` | by hand | type errors, also in the tests | nothing |
| API | `npm test` | by hand | wrong rules, access, order and limits | the network (requests are handed to the server), the clock in two tests |
| Browser | `npm run test:e2e` | by hand | screens, drag and drop, touch, the built app as it is started | in single tests: a failing answer, the date, the visitor's address |

## Coverage

| Part | API | Browser | By hand | Not covered |
| ---- | --- | ------- | ------- | ----------- |
| Accounts | sign-up, login, logout, input rules, cookie, 30 days, limits, JSON only | log out and in, expired login keeps unsaved text, another person logging in | behind HTTPS | counts after a restart, many addresses at once |
| Boards, lists, cards | create, rename, delete, invite, remove, leave, order, field rules, simultaneous moves | editing, questions before deleting, something deleted by someone else, a board that goes away, failed leaving, a slow save or create | | very large boards, two browsers saving the same card, length limits of the fields with emoji |
| Board access | owner and member rights, 404 to others | a removed member's next change | | |
| Browser app | | drag by mouse, keyboard and touch, overdue by time zone, header, phone scrolling | real phones | other browsers than Chromium, screen readers, a server that does not answer |
| PostgreSQL | dropped connections, idle and in the middle of a change | | | an upgrade with a second migration run, a database that stays down |

## Manual checks

### Drag and drop on real phones

When: a release that changes the board screen or dnd-kit. Do it on an iPhone with Safari and an Android phone.

1. Open a board with five lists, and swipe sideways and up and down, starting on a card. The board scrolls, and no card lifts.
2. Press and hold a card. It lifts, and no text is selected and no menu opens.
3. Hold it at the right edge. The lists scroll slowly enough that you can stop at the one you want.
4. Drop it, and reload. It is where you dropped it.

### Behind HTTPS

When: the first release on a host, and when the hosting changes.

1. Start the server with `TRUST_PROXY` set as the README says, and sign up through the public address.
2. In the browser's developer tools, the `session` cookie is `Secure` and `HttpOnly`.
3. Fail to log in 11 times. The 11th is refused. From another network, the same email still logs in.
