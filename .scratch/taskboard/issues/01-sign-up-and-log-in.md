# 01: Sign up, log in and log out

Spec: `../spec.md`

**What to build:** A visitor can sign up, is logged in at once, can log out and log back in, and stays logged in for 30 days. The app is installed, built and started with the three npm commands and prepares its own tables. This first slice also sets up the stack, the API test seam and the one API client the browser uses. Covers stories 1-9, 47 and 48.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] `npm install`, `npm run build` and `npm start` run the app, reading `DATABASE_URL` and `PORT` (3000 when not set)
- [x] Tables are created at startup, and data is kept on later starts
- [x] `POST /api/signup`, `/api/login`, `/api/logout` and `GET /api/me` behave as in the design and spec, including 400, 401 and 409 with an `error` body
- [x] Emails are unique regardless of letter case; passwords, sessions, cookie and field lengths follow the spec
- [x] The log in / sign up screen shows what went wrong; an ended login leads back to it
- [x] `npm test` runs API tests against a real PostgreSQL database separate from the one in `DATABASE_URL`
- [x] The screens work on a phone-sized display, look tidy, and say so when a change could not be saved (stories 44-46), checked by hand in a browser

## Comments

2026-12-26: Implemented and reviewed. The screens were checked in headless Chrome with phone emulation (iPhone SE size) and at desktop width, driven by a script, not on a real phone. "My boards" is a placeholder until ticket 02.
