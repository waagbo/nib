# Feature: Taskboard

Status: ready-for-agent
Category: enhancement

## Problem

A team needs one shared place to see its work and move it along.

## Solution

The app described in `docs/design.md`: boards with lists and cards that members drag between lists, usable on desktop and phone. That document holds the screens, the technology and the API contract, and this outline adds what it left open. Terms are those of `GLOSSARY.md`.

## Decisions

**Structure.** See `docs/architecture.md`. A web app, and one server with two modules: Accounts (sign-up, login, sessions) and Boards (boards, members, lists, cards, access and order). Web app and server share the API's types. The stack is ADR-0001.

**Access.**

- Sign-up is open, emails are unverified and an invite takes effect at once (ADR-0002). The app is treated as reachable from the internet.
- Only the owner renames or deletes a board, invites, and removes others. Every member does everything with lists and cards.
- A non-member gets 404 for a board and everything on it. A member attempting an owner-only action gets 403.
- A member may leave by removing themselves with the member removal request. The owner can't be removed, and ownership can't be transferred.
- A removed or departed member's assigned cards become unassigned.
- Inviting an email nobody has signed up with fails with "no user with that email". There are no pending invites.
- Emails are compared ignoring case.

**Login.**

- Passwords have at least 8 characters and are hashed with Node's scrypt (N=2^17, r=8, p=1, per the OWASP Password Storage Cheat Sheet). Node rejects these values unless `maxmem` is raised above its 32 MiB default.
- 10 failed logins in 15 minutes for one pair of email and client address block further tries for that pair. The count is held in memory. Trusting a reverse proxy's client address is set up when a host is chosen.
- The session ID is random, and only its hash is stored. A session lasts 30 days from last use.
- The cookie is `HttpOnly`, `SameSite=Lax`, and `Secure` when the app is reached over HTTPS. Plain HTTP keeps working for local network use.
- The API accepts only JSON bodies, which with `SameSite` covers cross-site request forgery.

**Behaviour.**

- There are no conflict warnings: the last write wins. Each move runs in a transaction, so order stays correct when two people act at once.
- A position past the end means last. Acting on something already deleted gets 404, and the web app reloads the board.
- An edit sends only the changed fields.
- Deleting a board, list or card is permanent and asks for confirmation first.
- A card is overdue when its due date is before today in the viewer's time zone, whichever list it is in.

**Drag and drop.** `@dnd-kit/react` 0.5.4 works with React 19 (found in slice 1). A quick swipe scrolls the board, and press and hold (250 ms) drags. A card is a drop target only while the pointer is over its list. Scrolling and dragging passed the check on a real phone after slice 4.

**API answers.** Unknown fields, wrong types and NUL characters get 400, a taken email 409, a blocked login 429. Request and response types live in `src/shared/api.ts`.

**Members.** Found in slice 2: an unknown email gets 404, an existing member 409, removing the owner 409. Remove and leave act at once, without confirmation. Changes to a board take its lock first and check membership after, so a removal can't be overtaken.

**Cards.** Found in slice 3: a description takes 10,000 characters, a title 500. A mouse drags after 5 px of movement, so a click opens the card. On a keyboard Enter opens and Space picks up. Cancel and Escape discard edits without asking. An open card has no address of its own.

**Managing.** Found in slice 4: lists are moved with "Move left" and "Move right" buttons, not dragged. List and board changes show once the server answers. Names and titles are trimmed before their length limits apply.

**Look.** Found in slice 5: on a phone (at most 40rem wide, or a touch screen at most 30rem high) the board's members, invite form, rename and delete wait behind a "Board menu" button, and a failure in them shows even with the menu closed. The server words the errors a form can get. Colours are tokens in `src/web/global.css`.

**Test seams.** See `docs/testing.md`.

- The HTTP API, the main seam: Vitest calling the server in-process against a real PostgreSQL. Covers permissions, validation, order and transactions.
- The built app in a browser: Playwright, at desktop size and phone size with touch. Covers drag and drop, the screens' use of the API, and that build and start work.

## Out of scope

Labels, comments, attachments, notifications, search, live updates, password reset, changing a profile, deleting an account, ownership transfer, email verification, pending invites, and choosing a host.

## Open questions

- How should dragging feel on a phone (scroll versus drag), and is a "move to…" menu also needed? Slice 5 decides.
- What should the screens look like? Slice 5.
- Should removing a member and leaving a board ask for confirmation? Both act at once today, and unassign cards. Slice 5.

## Slices

- [x] **1. First path**: a person signs up, logs in and out, creates a board, adds lists and cards, and drags a card to a new place that survives a reload.
  - `npm install`, `npm run build` and `npm start` run the app with only `DATABASE_URL` and `PORT` (3000 when unset), and the server prepares its own tables, also on a second start
  - Sign-up, login, logout and `GET /api/me` answer as in the design's API table, with errors as `{ "error": ... }`
  - The password, session, cookie and failed-login decisions above hold
  - My boards shows the boards the user is a member of and creates new ones
  - On a board, a member adds lists and cards with a title, each placed last
  - A card dragged within its list or to another list keeps its place after a reload, at desktop size and at phone size with touch
  - A signed-in non-member gets 404 on every board, list and card request built so far, and a signed-out request gets 401
  - Both test types run, and `docs/testing.md` describes them
  - The README says how to run the app and its tests
  - On a real phone, the board can be scrolled and a card dragged (by hand)
- [x] **2. Sharing a board**: the owner invites people by email and removes them, a member can leave, and the board shows its members.
  - `POST /api/boards/:id/members` answers 201 with the user, and the invited user sees the board on My boards and can change its lists and cards
  - An unknown email gets an error saying "no user with that email", and case is ignored
  - Inviting someone who is already a member is refused with an error, and changes nothing
  - A member who is not the owner gets 403 on inviting or removing others, and an outsider gets 404
  - `DELETE /api/boards/:id/members/:userId` removes a member (owner) or yourself (leaving), and answers 204
  - A removed or departed member gets 404 on the board, and their cards are unassigned
  - The owner can't be removed
  - The board screen shows the members, offers invite and remove to the owner and leave to the others, at desktop and phone size
- [x] **3. Card details**: a member opens a card over the board, edits title, description, due date and assignee, and deletes it.
  - Only a member of the board can be the assignee, checked under the board lock so it can't race a removal
  - A card on the board shows its title, due date and assignee, and an overdue one is clearly marked
  - An edit sends only the changed fields
  - `POST /api/lists/:id/cards` also takes the optional fields (slice 1 accepts only `title`)
  - Deleting asks for confirmation
- [x] **4. Managing lists and boards**: members rename, reorder and delete lists, and the owner renames and deletes boards.
  - A member renames a list (`PATCH /api/lists/:id` with `name`, at most 100 characters, not blank) and moves it (`position`, past the end means last), on desktop and phone, and the order survives a reload
  - `DELETE /api/lists/:id` answers 204, takes its cards with it and closes the gap, after a confirmation in the web app
  - The owner renames and deletes a board (`PATCH` and `DELETE /api/boards/:id`), deletion after a confirmation; it is gone from everyone's My boards
  - An outsider gets 404 on each of these, a signed-out request 401
  - A member who is not the owner gets 403 on renaming or deleting a board
- [ ] **5. Look and phone polish**: the four screens look tidy and work well on a phone. Built; what is left is checked and decided by the user.
  - The look of log in / sign up, My boards, board (with its members and list menus) and card is agreed with the user (by hand)
  - [proven] On a phone, the board's title, members and invite form leave most of the screen to the lists
  - [proven] Form errors are worded for people
  - On a real phone, tapping a card, the date picker, the card with the keyboard up and the back gesture work (by hand)
  - Scrolling and dragging on a real phone feel right, and the "move to…" question is decided (by hand)
