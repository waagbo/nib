# 05: Cards

**What to build:** Members can add a Card to a List by title, open it on top of the Board, edit its title and description, and delete it.

**Blocked by:** 04

**Status:** ready-for-agent

- [x] `POST /api/lists/:id/cards`, `PATCH` and `DELETE /api/cards/:id` handle title and description as in the spec; new Cards are placed last
- [x] `GET /api/boards/:id` returns each List's Cards in order
- [x] Descriptions are plain text with line breaks kept, up to 10,000 characters; titles are not blank and at most 200
- [x] Editing uses a Save button, and closing with unsaved changes warns
- [x] Deleting a Card asks for confirmation and leaves positions contiguous; deleting a List or Board removes its Cards
- [x] Non-Members get 404; acting on a Card that no longer exists shows an error
- [x] API tests cover the above
