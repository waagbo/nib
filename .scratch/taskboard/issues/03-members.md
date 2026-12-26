# 03: Members

**What to build:** Members see who is on a Board and add people by email. The Owner removes Members, and other Members can leave.

**Blocked by:** 02

**Status:** resolved

- [ ] The Board screen shows the Members
- [ ] Any Member can add a User by email (ignoring case), effective at once
- [ ] Unknown email is 404 "No user with that email"; an existing Member is 409
- [ ] The Owner can remove another Member after confirming; a non-Owner attempting it gets 403
- [ ] A Member can leave after confirming and lands on My boards
- [ ] The Owner cannot leave or be removed (403)
- [ ] A removed or departed User gets 404 on the Board and no longer sees it on My boards
- [ ] What this adds is tidy, usable on a phone, and covered by tests
