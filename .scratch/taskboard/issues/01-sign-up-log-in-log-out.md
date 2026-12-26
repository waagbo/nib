# 01: Sign up, log in and log out

**What to build:** The first working path through the whole app, as described in the spec (`../spec.md`, stories 1–8 and 47–49). A visitor signs up with name, email and password and is logged in, stays logged in across reloads, logs out and logs in again. `npm install`, `npm run build` and `npm start` run it, and the server prepares its own tables. This ticket also sets up both test seams for later tickets to build on.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Signup, login, logout and "me" requests behave as in the spec's API, including the error shape and status codes
- [ ] Emails are unique regardless of capitals, passwords need at least 8 characters and are stored only as salted slow hashes
- [ ] The login is a cookie with the properties in the spec, backed by a session in PostgreSQL that lasts 30 days
- [ ] Log in / sign up screen shows clear errors; a User whose login has ended is sent there
- [ ] One server delivers the API and the user interface, reads `DATABASE_URL` and `PORT` (default 3000), and starts cleanly on both an empty and an existing database
- [ ] Opening or reloading any screen's address serves the app
- [ ] API tests run against a real PostgreSQL, and a browser test covers sign up, log out and log in
- [ ] README explains how to run and test
- [ ] The screens are tidy and usable on a phone
