# Testing

Run `npm test` before a merge. The type check and all three test types must pass. Nothing runs it for you.

It needs `DATABASE_URL` to point at a PostgreSQL server where its user may create databases, and Google Chrome installed. The API and browser tests each make a `taskboard_test_…` database and drop it afterwards.

![Testing](testing/testing.drawio.svg)

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Unit | `npm run test:unit` | by hand | wrong rules for input, order, dates and passwords | nothing |
| API | `npm run test:api` | by hand | wrong answers, access holes, broken order in the database | nothing |
| Browser | `npm run test:e2e` | by hand | screens that do not work with the built server, on desktop and phone size | the phone: Chrome with a small touch screen |

`npm run typecheck` checks the types of the code and the tests.

## Coverage

| Part | Unit | API | Browser | By hand | Not covered |
| ---- | ---- | --- | ------- | ------- | ----------- |
| Browser app | overdue, dates, initials, a moved card | | drag by mouse, touch and keyboard; edit and delete cards; lists and boards; invite and remove; log in and out | feel on a real phone | Safari and Firefox; a failed save; a session ending while open; a cancelled drag |
| Web server | | broken JSON, unknown API address | serves the app | clean start | security headers; too large a body; database down; port in use; shutdown |
| Accounts | password hashing, email and password rules | sign up, log in, log out, refusals, stored hashes, cookie flags | log in and out, wrong password | | session expiry; the Secure flag; two sign-ups with one email at once |
| Boards | placing, field checks | order of lists and cards, moves at the same time, every card field, bad input | through the screens | | very large boards; a delete during a move |
| Board access | | strangers refused on every board request, owner-only actions, login required (sampled) | a removed member loses the board | | removal during that member's request; login required on every address |
| Database | | tables made in an empty database | | clean start | starting on existing tables; two servers starting at once; changing the tables of an older version |

## Manual checks

### Feel on a real phone

When: drag and drop or the board's layout changed.

1. Start the app, open it on a phone, and make a board with three lists and a few cards.
2. Swipe sideways, starting on a card. The board must scroll, and no card may move.
3. Press and hold a card until it lifts, drag it to the right edge, and drop it in the last list. The board must scroll during the drag.
4. Reload. The card must still be in the last list.

### Clean start

When: before a release, or when dependencies or the build changed.

1. Clone into an empty folder, and set `DATABASE_URL` to an empty database.
2. Run `npm install`, `npm run build` and `npm start`.
3. Open `http://localhost:3000` and sign up. The "My boards" screen must appear.
4. Stop the server and start it again. You must be able to log in with the same account.
