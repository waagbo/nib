# User story: Taskboard

## Prompt

> Build the app described in docs/design.md.

## Technical

### Technology

| Part | Decision |
| --- | --- |
| Runtime | Node.js 22 |
| Database | PostgreSQL 16 |
| Server | Fastify |
| User interface | React with Vite, as a single-page app |
| Drag and drop | dnd-kit |
| Database access | Plain SQL with `pg`, no ORM |
| Tables | Numbered SQL files that the server applies when it starts |
| Styling | CSS Modules, no component library |
| Tests | Vitest for the API, against a real PostgreSQL. Playwright for the browser. |
| Hosting | Not decided |

### Login and security

- The app may be on the public internet, behind a host that provides HTTPS. Anyone can sign up.
- Sessions are stored in the database, so logging out really ends them. A login lasts 30 days.
- The session cookie is `HttpOnly` and `SameSite=Lax`, and `Secure` over HTTPS.
- Passwords are hashed with Node's built-in `scrypt`.
- After 10 failed logins for one email from one address within 15 minutes, the next ones are refused with 429. The counts are in memory and reset on a restart.
- Sign-ups from one address are limited too.
- The API accepts only JSON bodies.

### API

- 401 without a login, 403 when a member tries something only the owner may do.
- 404 for anything a person has no access to, the same as when it does not exist.
- A position past the end means last. A card cannot move to another board.
- Saving a card sends only the fields that changed.
- After a failed change, the browser reloads the board.

## Domain

### Accounts

- An email belongs to one account. Capital letters make no difference.
- A password has at least 8 characters.
- Emails are not verified. Someone could sign up with another person's address, and that risk is accepted.
- There is no password reset, no profile change and no account deletion.
- Unsaved text in a card survives an expired login.

### Boards and members

- Only the owner renames or deletes the board, and invites or removes members.
- Every member can do everything with lists and cards.
- An invitation takes effect at once. An email without an account gives a clear message.
- Members can leave a board. The owner cannot, and ownership cannot be handed over.
- When a member leaves or is removed, their cards on that board have no assigned member any more.
- The members of a board see each other's names and emails.
- A new board has no lists.

### Lists and cards

- A card is overdue from the day after its due date, by the calendar of the person who looks at it. That also holds in a list called "Done".
- Names have up to 100 characters, card titles up to 200, and descriptions up to 10,000.
- Lists are reordered with "Move left" and "Move right".
- Deleting is permanent. The app asks first for a board, a list and a card, and before a member leaves or is removed.
- A card is saved with a button. The app asks before it throws away unsaved text.

### Working together

- When two people change the same thing, the last change wins.
- When something was already deleted by someone else, the app says so and reloads the board.

### On a phone

- A swipe scrolls, and press and hold lifts a card.
- At the edge of the screen, the lists scroll slowly enough to stop at the one you want.
- The header fits: "Log out" does not fall onto a row of its own.

### What to build first

Sign up, create a board, add two lists and a card, drag the card to the other list, and find it there after a reload.

## docs/design.md

### Taskboard: basic design

A team keeps its work on boards. A board has lists, side by side, such as "To do", "Doing" and "Done". A list has cards, and people drag the cards from list to list as the work moves on.

### What people can do

- Sign up with name, email and password, log in, and log out.
- Create, rename and delete boards. The front page shows the boards they are a member of.
- Invite others to a board by the email they signed up with, and remove them again. The person who created the board is its owner.
- Add, rename, reorder and delete lists.
- Add cards, open a card to edit it, and delete it. A card has a title, a description, a due date and one assigned member.
- Drag a card to another place in its list, or to another list. The order is the same for everyone, and it is still there after a reload.

Only the members of a board can see it or change it.

### The screens

1. **Log in / sign up**
2. **My boards**: the boards, and a way to make a new one.
3. **Board**: the lists side by side with their cards, drag and drop, and the members. A card shows its title, its due date (clearly marked when it has passed) and who has it.
4. **Card**: opens on top of the board, and shows every field.

It should look tidy and be pleasant to use. The board must also be usable on a phone.

### Technology

- TypeScript for everything: the server and the browser code.
- PostgreSQL is the only data store.
- One Node.js server delivers both the API and the user interface.
- `npm install`, `npm run build` and `npm start` are all it takes to run it. The server reads `DATABASE_URL` and `PORT` (3000 when it is not set) from the environment, and prepares its own tables when it starts.

### The API

JSON in and out. The login is kept in a cookie. Errors have a fitting status code and the body `{ "error": "what went wrong" }`.

| Request | Body | Answer |
| --- | --- | --- |
| `POST /api/signup` | `name`, `email`, `password` | 201, the user; also logs in |
| `POST /api/login` | `email`, `password` | 200, the user |
| `POST /api/logout` | | 204 |
| `GET /api/me` | | 200, the user, or 401 |
| `GET /api/boards` | | 200, an array of boards |
| `POST /api/boards` | `name` | 201, the board |
| `GET /api/boards/:id` | | 200, the board with everything on it |
| `PATCH /api/boards/:id` | `name` | 200, the board |
| `DELETE /api/boards/:id` | | 204 |
| `POST /api/boards/:id/members` | `email` | 201, the user |
| `DELETE /api/boards/:id/members/:userId` | | 204 |
| `POST /api/boards/:id/lists` | `name` | 201, the list, placed last |
| `PATCH /api/lists/:id` | `name` and/or `position` | 200, the list |
| `DELETE /api/lists/:id` | | 204, its cards are deleted too |
| `POST /api/lists/:id/cards` | `title`, and optionally the other fields | 201, the card, placed last |
| `PATCH /api/cards/:id` | any of `title`, `description`, `dueDate`, `assigneeId` | 200, the card |
| `POST /api/cards/:id/move` | `listId`, `position` | 200, the card |
| `DELETE /api/cards/:id` | | 204 |

- User: `{ id, name, email }`
- Board: `{ id, name, ownerId }`. `GET /api/boards/:id` adds `members` (users) and `lists`, in order.
- List: `{ id, name, position }`. On a board it also has `cards`, in order.
- Card: `{ id, listId, title, description, dueDate, assigneeId, position }`. `dueDate` is a date such as `2027-03-01`, or null. `assigneeId` is a member of the board, or null.
- `position` counts from 0. Moving something to a position puts it there, and the others make room.

### Not in this version

Labels, comments, attachments, notifications, search, and live updates while someone else is working on the same board.
