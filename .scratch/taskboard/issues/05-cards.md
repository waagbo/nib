# 05: Cards

**What to build:** Members add Cards to a List, open one on top of the Board, edit it, and delete it. Due dates show on the Board and Overdue Cards stand out.

**Blocked by:** 04

**Status:** resolved

- [ ] A Card is added with just a title (other fields optional in the API) and placed last
- [ ] The open Card shows its title, description and Due date over the Board
- [ ] Each field saves when the User finishes editing it; a failed save is reported
- [ ] A blank title is 400
- [ ] A Due date can be set and cleared, travels as `YYYY-MM-DD` or null, and never shifts by a day
- [ ] A Card shows its Due date on the Board and is clearly marked when the date is before today for the viewer, in any List; due today is not Overdue
- [ ] A Card can be deleted after confirming; positions stay without gaps
- [ ] Deleting a List deletes its Cards
- [ ] Non-Members get 404 on every Card request
- [ ] What this adds is tidy, usable on a phone, and covered by tests
