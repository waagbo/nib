# Testing

Before a merge, run `npm test`. The type check, all API tests and all browser tests must pass. No CI service runs them, so a person starts them.

![Testing](testing/testing.drawio.svg)

## Setup

- Run `npm install`. For the browser tests, run `npx playwright install chromium` one time.
- Start PostgreSQL 16. The tests need a role that can create databases.
- The default is `postgres://taskboard:taskboard@127.0.0.1:5432/taskboard`. To use a different one, set `TEST_DATABASE_URL`.
- Keep port 3000 free for `test/api/process.test.ts`, and port 3100 for the browser tests.
- Close the connections that other roles have to the test databases. The tests cannot delete a database that another role uses.
- Do not start two browser test runs on one PostgreSQL at the same time. Each run deletes and creates the database `taskboard_browser`.

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Type check | `npm run typecheck` | by hand, before a merge | type errors in the source, the tests and the configuration files | nothing |
| API tests | `npm run test:api` | by hand, before a merge | wrong rules, access, order and errors, database failures, start and stop of the server, settings | a proxy makes the database faults, SQL sets up what requests cannot (an old session, a held lock), a test clock moves the login pause |
| Browser tests | `npm run test:browser` | by hand, before a merge | wrong screens, dragging, messages after a failed request, tabs that disagree about who is logged in | emulated phone, touch input sent through the Chrome DevTools Protocol, some tests set the time zone, use a fake clock or answer requests in place of the server |

`npm run test:browser` builds the app first. It runs each test in desktop Chrome and on an emulated Pixel 7. The desktop run skips the touch tests.

## Coverage

| Part | API tests | Browser tests | By hand | Not covered |
| ---- | --------- | ------------- | ------- | ----------- |
| Browser app | | sign-up, login, logout, a session that ends, tabs in step, boards, lists, cards, rename, delete and reorder, invite, remove and assign members, the screen of a removed user, the card window, due dates in the viewer's time zone, a delete that waits for saves, things that another user deleted, drag by mouse, touch and keyboard, loading, empty and error states, unsaved text, unknown save results, long words, on a phone: sideways swipe and press-and-hold, scroll at the edges during a drag and its speed, grey text in fields not cut off, taps on each action, no sideways page scroll, member panel that folds (width and height limits), short assignee on a card, control sizes | layout with long words, look and drag on a real phone (not done yet) | browsers other than Chromium (also iOS Safari), the native date and assignee pickers on a phone, screen readers, a server error other than 503 |
| Server | security headers, JSON only, size limits, database down, slow, cut or read-only, time limits, two starts, `PORT`, `LOGIN_ATTEMPTS`, `TRUST_PROXY`, `SIGTERM` and `SIGINT` (also while the server loads) | built app starts and serves the screens | container image | a stop during a request, a second signal during a stop, many users, a 500 error, a new migration on a database with data |
| Accounts | sign-up, login, logout, session expiry and renewal, login pause, used email, same email at the same time, input errors, session cookie, only hashes stored, database failures at login and logout | sign-up, login and logout with their errors, the pause message | | equal answer times for a wrong password and an unknown email, the pause after a server restart |
| Boards | member access, 401, 403 and 404, access before the body, new boards, lists and cards, invite and remove members, unassigned cards after a removal, rename and delete of boards and lists, edit and delete of cards, assignee must be a member, list order, card moves, changes at the same time, one snapshot for a read, a database lost during a rename, an edit, a delete, a list reorder, an invite or a removal | boards, lists, cards, moves, members and assignees, owner actions hidden from members | | a board with many members, lists or cards |

## Manual checks

### Layout with long words

When: a change to `src/web/styles.css` or to the structure of a screen.

1. Run `npm run build`, then `npm start` with `DATABASE_URL` set to an empty database.
2. Click "Sign up", and sign up with a name of more than 60 characters without spaces.
3. Create a board, a list and a card. Give each a name of the same kind. Invite a second account that has a long name and email.
4. Open "My boards" and the board, which show the header, in a wide window, then in a window about 375 pixels wide. In the narrow window, click "Members" to open the panel. You can use the device mode of the browser.
5. On the board, also open the rename form of the board and of a list, and open the card. Give the card a long description and one of the members.
6. Look at each screen, or at a screenshot of it. The long words must break inside their boxes. No text can overlap or be cut off, but the assignee on a card can end with "…". The page must not scroll sideways, but the lists on a board can.

### Look and drag on a real phone

When: a change to `src/web/styles.css` or to how drag works.

1. Run `npm run build`, then `npm start` on a computer that the phone can reach.
2. Open the app on the phone, sign up, and make a board with three lists and some cards.
3. Swipe sideways from a card. The lists must scroll, and no card can move.
4. Press and hold a card, then move it to a different list. The card must follow your finger.
5. Press and hold the ⠿ bar, then move the list. The list must follow your finger.
6. Drag a card to the screen edge, and stop on the next list. The lists must scroll slowly enough to stop there.
7. Open a card with ✎, set a due date and an assignee, and save.
8. Look at each screen. The look must be tidy, and the press time and the list width must feel correct.

### Container image

When: a change to `Dockerfile`, `.dockerignore`, `src/server/main.ts` or the dependencies.

1. Run `docker build -t taskboard .`.
2. Start the image as `README.md` shows, with an empty database, `PORT=8080`, `LOGIN_ATTEMPTS=1` and `TRUST_PROXY=true`.
3. Open the app and sign up. The screens must show, and the sign-up must work.
4. Send two wrong logins with the header `X-Forwarded-For: 203.0.113.1`. The second answer must be 429.
5. Send one wrong login with the header `X-Forwarded-For: 203.0.113.2`. The answer must be 401.
6. Run `docker exec taskboard id`. The user must not be `root`.
7. Run `docker stop taskboard`. It must stop in less than 2 seconds, with exit code 0.

