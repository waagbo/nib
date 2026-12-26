# Testing

Run `npm run typecheck` and `npm test` before a merge; both must pass. The tests need `TEST_DATABASE_URL` or `DATABASE_URL`, for a PostgreSQL role that may create databases, and once `npx playwright install chromium`.

![Testing](testing/testing.drawio.svg)

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Unit | `npm run test:unit` | by hand | wrong date, order and password rules | nothing |
| API | `npm run test:api` | by hand | wrong answers, access holes, broken positions | nothing |
| End-to-end | `npm run test:e2e` | by hand | screens that do not work: clicks, drag, keyboard, touch | the phone: Chromium imitates a Pixel 7 |

Each API test file and each end-to-end run makes a database of its own and drops it afterwards. End-to-end uses port 3100, or `E2E_PORT`.

## Coverage

| Part | Unit | API | End-to-end | By hand | Not covered |
| ---- | ---- | --- | ---------- | ------- | ----------- |
| Web app | | | cards dragged by mouse, keyboard and touch; card edit and delete; overdue mark; boards, lists, members; members panel on a phone | real phone, look | Firefox, Safari; most error messages; a failed save; dragging in long, scrolled lists |
| Server entry | | error bodies, oversized body, other sites refused, tables prepared twice | serves the built app | restart | database down or lost; altering old tables |
| Accounts | password hashing | sign-up, login, logout, expiry, cookie flags, what is stored | sign-up, logout, login, wrong password | | |
| Boards | | access for each route, owner rules, input checks, positions, simultaneous changes | the same actions from the screen | | large boards; removing a member while they are being assigned |
| Shared | dates, overdue, placing | | | | time zones far from the server's |
| PostgreSQL | | used for real | used for real | | |

## Manual checks

### Real phone

When: the board's layout or drag and drop changes.

1. Open a board with three lists, one holding more cards than fit the screen, on an iPhone and an Android phone.
2. Swipe up and down and sideways, starting on a card: the board scrolls and nothing is picked up.
3. Hold a card, then drag it to the next list and to the bottom of the long one: it lands where dropped, and is still there after a reload.
4. Open a card and the members panel: every field and button is on the screen.

### Look

When: the styles change.

1. View the log-in screen, My boards, a board and a card at desktop and phone width.
2. Nothing overlaps or is cut off, and an overdue date stands out.

### Restart

When: `schema.ts` changes.

1. Start the previous version, add a board with a card, and stop it.
2. Start the new version on the same database: it starts without errors, and the card can be opened, edited and moved.
