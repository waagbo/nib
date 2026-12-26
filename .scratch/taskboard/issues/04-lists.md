# 04: Lists

**What to build:** Members add, rename, delete and reorder a Board's Lists, shown side by side.

**Blocked by:** 02

**Status:** resolved

- [ ] An empty Board shows a clear "Add a list" prompt
- [ ] A new List is placed last; blank names are 400
- [ ] Lists can be renamed, and deleted after confirming
- [ ] Each List's menu has "Move left" and "Move right"
- [ ] Positions count from 0 without gaps after adds, moves and deletes, including concurrent moves
- [ ] A position past the end puts the List last; negative or non-integer is 400
- [ ] Non-Members get 404 on every List request
- [ ] The order is the same after a reload
- [ ] What this adds is tidy, usable on a phone, and covered by tests
