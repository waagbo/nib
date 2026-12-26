# Taskboard: basic design

A team keeps its work on boards. A board has lists, side by side, such as "To do", "Doing" and "Done". A list has cards, and people drag the cards from list to list as the work moves on.

## What people can do

- Sign up with name, email and password, log in, and log out.
- Create, rename and delete boards. The front page shows the boards they are a member of.
- Invite others to a board by the email they signed up with, and remove them again. The person who created the board is its owner.
- Add, rename, reorder and delete lists.
- Add cards, open a card to edit it, and delete it. A card has a title, a description, a due date and one assigned member.
- Drag a card to another place in its list, or to another list. The order is the same for everyone, and it is still there after a reload.

Only the members of a board can see it or change it.

## The screens

1. **Log in / sign up**
2. **My boards**: the boards, and a way to make a new one.
3. **Board**: the lists side by side with their cards, drag and drop, and the members. A card shows its title, its due date (clearly marked when it has passed) and who has it.
4. **Card**: opens on top of the board, and shows every field.

It should look tidy and be pleasant to use. The board must also be usable on a phone.

## Technology

- TypeScript for everything: the server and the browser code.
- PostgreSQL is the only data store.
- One Node.js server delivers both the API and the user interface.
- `npm install`, `npm run build` and `npm start` are all it takes to run it. The server reads `DATABASE_URL` and `PORT` (3000 when it is not set) from the environment, and prepares its own tables when it starts.

## The API

JSON in and out. The login is kept in a cookie. Errors have a fitting status code and the body `{ "error": "what went wrong" }`. When the server does not know if a change was saved, the body of its 503 also has `maybeSaved: true`. The exception is a write that the user did not ask for, the creation of a session at login or its renewal by use: that 503 has no `maybeSaved`.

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

## Not in this version

Labels, comments, attachments, notifications, search, and live updates while someone else is working on the same board.
