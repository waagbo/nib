# 02: Boards

**What to build:** A User sees their Boards on the front page, creates one (becoming its Owner), opens it, renames it, and as Owner deletes it. Nobody else can tell it exists.

**Blocked by:** 01

**Status:** resolved

- [ ] My boards lists only the Boards the User is a Member of, and says how to make one when there are none
- [ ] Creating a Board makes the User its Owner and a Member; it starts with no Lists
- [ ] Opening a Board returns it with `members` and `lists`
- [ ] A Member can rename it; a blank name is 400
- [ ] The Owner can delete it after confirming; a non-Owner Member is refused with 403
- [ ] A non-Member gets 404 on every Board request; not logged in is 401
- [ ] What this adds is tidy, usable on a phone, and covered by tests
