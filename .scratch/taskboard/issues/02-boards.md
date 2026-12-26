# 02: Boards

**What to build:** A User sees the Boards they are a Member of on the front page, creates one (becoming its Owner), opens it, renames it and, as Owner, deletes it (spec stories 9–14 and 22).

**Blocked by:** 01.

**Status:** done

- [x] The Board requests behave as in the spec's API; the Owner is always a Member
- [x] A User who is not a Member gets 404 for a Board, and requests without a login get 401
- [x] "My boards" lists only the User's Boards and offers an obvious way to make one when there are none
- [x] Opening a Board shows its name and allows renaming
- [x] Only the Owner can delete, after confirming
- [x] API tests and a browser test cover creating and opening a Board
- [x] Usable on a phone
