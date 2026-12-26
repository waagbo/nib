# 06: Assign Cards to Members

Spec: `../spec.md`

**What to build:** A Member picks a Card's Assignee among the Board's Members, or clears it, and the Board shows who has each Card. Cards become unassigned when their Assignee is removed or leaves. Covers stories 23, 33 and 35.

**Blocked by:** 03, 05

**Status:** ready-for-agent

- [ ] `assigneeId` can be set when creating or updating a Card, and cleared
- [ ] Assigning a non-Member is 400
- [ ] Removing or leaving unassigns that User's Cards on that Board only, and inviting them back does not restore them
- [ ] API tests cover these
- [ ] The screens work on a phone-sized display, look tidy, and say so when a change could not be saved (stories 44-46), checked by hand in a browser
