# Taskboard

A small web app where a team keeps its work on shared boards, in the style of Trello.

The design is in [docs/design.md](docs/design.md).

## Run it

You need Node.js 20.19 or newer (or 22.12 or newer) and a PostgreSQL database.

```sh
npm install
npm run build
DATABASE_URL=postgres://user:password@localhost:5432/taskboard npm start
```

The server listens on `PORT` (3000 when it is not set) and creates its tables when it starts.
Serve it over HTTPS in production, so that passwords and the login cookie are not sent in the clear.

## Test it

The API tests start the built server against a real database. Use a throwaway one, as they leave data behind.

```sh
TEST_DATABASE_URL=postgres://user:password@localhost:5432/taskboard_test npm test
```

## Who may do what

Every member of a board can rename it and work with its lists and cards.
Only the owner can invite people, remove them and delete the board.
Other members can leave, and the owner cannot be removed.
Removing a member unassigns their cards.

## Layout

| Path | Contents |
| --- | --- |
| `src/server` | The API (Express and `pg`) and the server that also serves the user interface |
| `src/client` | The user interface (React, with dnd-kit for drag and drop) |
| `src/shared` | Types and limits used by both |
| `test` | API tests |

## Using the board

Drag cards and lists with the mouse. On a touch screen, press and hold first, so that swiping still scrolls.
With the keyboard, focus a card or a list's ⠿ handle, press Space to pick it up, move it with the arrow keys,
and press Space to drop it. Enter opens a card.
