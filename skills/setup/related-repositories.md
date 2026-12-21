# Related Repositories

Other repositories this one's work depends on knowing. Read them for facts you would otherwise ask the user for: a contract, a type, how a caller uses this repository.

- **<name>** (<what it is; when to read it>): `../<name>`. Clone from `<remote>` if missing.

## Rules

- **Read its instructions first.** Before reading a related repository's code, read its `AGENTS.md` or `CLAUDE.md`.
- **A clone can be stale.** Run `git -C <path> fetch` and `git -C <path> status` before trusting it. When it is behind its remote, tell the user; pulling is their call.
- **Read-only from here.** When a related repository needs a change, tell the user and offer to file an issue in that repository's tracker.
