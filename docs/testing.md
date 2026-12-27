# Testing

Before a merge, run `npm run typecheck` and `npm test`. The two commands must pass. There is no CI service, thus a person or an agent runs them.

The tests use `DATABASE_URL`. Its role must be able to create databases. Each test file or worker makes its own database and drops it after the tests.

![Testing](testing/testing.drawio.svg)

## Test types

| Type | Command | Runs | Catches | Fakes |
| ---- | ------- | ---- | ------- | ----- |
| Types | `npm run typecheck` | by hand | type errors in server, web app and tests | nothing |
| API | `npm run test:api` | by hand | errors in access, order, limits and database failures | a proxy makes the database fail |
| Browser | `npm run test:browser` | by hand | errors in drag and drop, touch, phone layout, screen states and browser requests | some tests fake server answers and the clock, the phone tests emulate the screen and the finger |

To run one API file, use `npx vitest run tests/api/boards.test.ts`. To run one browser file, use `npm run build && npx playwright test states.spec.ts`.

## Coverage

| Part | API | Browser | By hand | Not covered |
| ---- | --- | ------- | ------- | ----------- |
| Accounts | sign-up, login and logout, limit of failed logins, session, proxy headers, database failures during login | sign-up and login screens, ended session, second tab, kept text | | a real HTTPS proxy |
| Boards | access (404, 401), lists and cards, moves at the same time, retried creates, invite and remove members, owner-only actions, read, change and delete cards, rename, reorder and delete boards and lists | make a board, drag and drop, failed move, typed text, members, removed member, card window, due dates, unsaved card text, rename, reorder and delete of boards and lists, press-and-hold drag, swipes, speed of scrolling at the edge during a drag, every action by tap on a phone, phone layout and its 600 px limit | press-and-hold and swipe on a real phone | a second finger on the screen |
| Server | database down, slow, dropped or with errors, time limits, bad paths | start without `PORT` or `DATABASE_URL`, settings for login limit and proxy | install and start | |
| Web app | | loading, empty and failed states, time limit, warning before the page closes, layout with long words | how long words look | browsers other than Chromium, real iOS behaviour except in the phone check |

## Manual checks

### Install and start

When: before a release, or after a change to `package.json` or the build.

1. Clone the repository into an empty folder.
2. Run `npm install`, `npm run build` and `npm start`.
3. Open `http://localhost:3000`. The sign-up screen must show.

### Layout with long words

When: after a change to a style or to a screen. The browser tests find a page that is too wide, but they do not find a layout that looks bad.

1. Make a board, a list and a card. Give each a name of 100 letters without spaces. Use the same type of name for the user.
2. Open each screen in a window 1280 px wide and in a window 375 px wide.
3. The page must not scroll sideways. The row of lists can scroll sideways.

### Touch on a real phone

No person did this check on a real phone yet. An emulated phone took its place for the first version.

When: after a change to drag and drop, to the card style or to the phone layout.

1. Run `npm run build` and `npm start` on a computer.
2. On a phone in the same network, open `http://<address of the computer>:3000`.
3. Sign up. Make a board with two lists and three cards.
4. Press a card and hold it. The card must become pale, and the phone must not select text or open a menu.
5. Hold the card at the edge of the screen. The lists must scroll slowly enough to stop at a list. Move the card to the other list and release it. The card must stay there after you load the page again.
6. Swipe sideways and then up, and start each swipe on a card. The screen must move, and no card must move.
7. Tap a card. The card window must open.

