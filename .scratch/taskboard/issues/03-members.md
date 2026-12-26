# 03: Members

**What to build:** Members see who is on a Board and who the Owner is. The Owner Invites Users by email and removes Members; other Members can leave (spec stories 15–20, 22 and 46).

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] Invite and removal requests behave as in the spec's API
- [ ] Inviting an unknown email answers 404 "no user with that email"; inviting an existing Member answers 409
- [ ] A Member who is not the Owner gets 403 on inviting, removing others and deleting the Board
- [ ] A Member can remove themselves; the Owner can never leave or be removed
- [ ] Someone removed while the Board is open is taken to "My boards" with a message on their next action
- [ ] API tests cover the permissions, and a browser test covers inviting a Member
- [ ] Usable on a phone
