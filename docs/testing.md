# Testing

Run `npm test` before a merge: types, API and browser tests must all pass. Nothing runs it automatically.

![Testing](testing/testing.drawio.svg)

## Test types

| Type    | Command                | Runs    | Catches                                        | Fakes |
| ------- | ---------------------- | ------- | ---------------------------------------------- | ----- |
| Types   | `npm run typecheck`    | by hand | type errors in server, web app and tests       | nothing is run |
| API     | `npm run test:api`     | by hand | rules, access, ordering, limits, what is saved | no network: requests are injected into the app. The clock, for the login limit |
| Browser | `npm run test:browser` | by hand | screens, drag and drop, touch, lost text       | a phone is Chromium with touch. The clock and time zone, for due dates |

API and browser tests need PostgreSQL in `TEST_DATABASE_URL` or `DATABASE_URL`. Browser tests also need
`npx playwright install chromium`, and port 3100 free.

## Coverage

| Part | API | Browser | By hand | Not covered |
| ---- | --- | ------- | ------- | ----------- |
| Accounts | sign-up, login, logout, cookie flags, 30-day end, input rules, both limits, other spellings of an email, spoofed address | sign-up, login, logout, wrong password, expired login and what it leaves on screen, server unreachable at start | HTTPS behind the host | sign-up limit running out after an hour; counts after a restart |
| Boards | create, rename, delete, invite, remove, leave, owner only, 404 for others, inviting while the board is deleted | the same actions and their questions, board taken away mid-edit, Back after a board is gone, failed deletion | | renaming a board while it is deleted |
| Boards: lists and cards | add, edit, move, delete, order, field limits, assignee cleared, moves at once | rename and reorder lists, edit and delete cards, unsaved text, deleted by someone else, chosen assignee leaves, emoji and too-long text in a card, overdue | | two people saving the same card at once; very large boards; emoji in names, in the browser |
| Web app | | drag by mouse, keyboard and touch, swipe, edge scrolling, narrow header | real phone, other browsers | screen reader use; dragging to another list with the keyboard; lost network during drag or save; server errors |
| Web files | | reload at a board's address | | |
| Database | tables created on an empty database | | | updating a database with data; database down |

## Manual checks

### Real phone

When: a change to drag and drop or to the layout.

1. Open a board with four lists on an iPhone and on an Android phone.
2. Swipe across a card. The lists scroll and the card stays.
3. Press and hold a card. It lifts.
4. Hold it at the right edge. The lists scroll slowly enough that you can stop at the third one.
5. Let go. After a reload the card is where you left it.

### Other browsers

When: before a release.

1. In Firefox and Safari, sign up, make a board with two lists and a card, and drag the card across.
2. Open the card, type in the description and press Escape twice. It asks both times, and the text stays.
3. Set a due date in the past. The card says "Overdue".

### HTTPS behind the host

When: the first deployment, and after a change of host.

1. Sign up on the public address and open the browser's developer tools.
2. The `session` cookie is `Secure`, `HttpOnly` and `SameSite=Lax`.
