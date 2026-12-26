# 02: Boards

**What to build:** The front page shows the Boards a User is a Member of. A User can create a Board, becoming its Owner, open it and rename it. The Owner can delete it.

**Blocked by:** 01

**Status:** ready-for-agent

- [x] `GET` and `POST /api/boards`, and `GET`, `PATCH` and `DELETE /api/boards/:id` behave as in the spec
- [x] A new Board has no Lists and its creator as its only Member
- [x] Non-Members get 404 on every Board request
- [x] Only the Owner may delete (403 otherwise), and the screen asks for confirmation
- [x] Blank names (including only spaces) and names over 200 characters get 400
- [x] My boards and the Board screen support all of the above
- [x] API tests cover the above
