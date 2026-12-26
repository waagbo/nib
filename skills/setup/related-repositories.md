# Related repositories

This repository uses facts from other repositories. Read them for such facts before you ask the user: a contract, a type, or how a caller uses this repository.

- **<name>** (<what it is, and when to read it>): `../<name>`. If it does not exist, clone it from `<remote>`.

## Rules

- **Read its instructions first.** Read the `AGENTS.md` or `CLAUDE.md` of a related repository before you read its code.
- **A clone can be old.** Run `git -C <path> fetch` and `git -C <path> status` before you use it. If its remote has newer commits, tell the user. The user decides when to pull.
- **Do not change it from here.** If a related repository must change, tell the user, and offer to make an issue in its tracker.
