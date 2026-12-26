# 03: Members

**What to build:** A Board shows its Members and Owner. Members can invite a User by email and can leave. The Owner can remove Members.

**Blocked by:** 02

**Status:** ready-for-agent

- [x] `POST /api/boards/:id/members` and `DELETE /api/boards/:id/members/:userId` behave as in the spec
- [x] Inviting matches email in any letter case; an unknown email gets 404 and an existing Member gets 409. No email is sent
- [x] Any Member can invite and leave; only the Owner can remove another Member (403 otherwise)
- [x] The Owner cannot leave or be removed
- [x] A removed or departed User no longer sees the Board and gets 404 on it
- [x] Someone removed while the Board is open is told it is no longer available and taken to My boards on their next request
- [x] API tests cover the above
