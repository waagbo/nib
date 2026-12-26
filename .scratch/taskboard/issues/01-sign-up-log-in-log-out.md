# 01: Sign up, log in and log out

**What to build:** A visitor signs up, is logged in at once, logs out and logs back in, using the app as delivered by the one Node.js server. This first slice also lays down the project: build and start commands, table preparation on startup, and the API and browser test setups that later tickets add to.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [ ] `npm install`, `npm run build` and `npm start` run the app, reading `DATABASE_URL` and `PORT` (3000 when unset)
- [ ] The server prepares its own tables on startup, and restarting against the same database keeps the data
- [ ] `POST /api/signup`, `/api/login`, `/api/logout` and `GET /api/me` behave as in the design
- [ ] Emails are unique ignoring case (409 on reuse); blank name or password under 8 characters is 400; wrong login is 401
- [ ] Passwords are stored hashed; the session is in PostgreSQL behind an HTTP-only cookie, lasts 30 days, and ends on the server at logout
- [ ] The log in / sign up screen shows errors clearly; a User whose login has ended is sent back to it
- [ ] Loading or reloading any screen's address serves the app
- [ ] API and browser tests run against the running server with real PostgreSQL, in their own throwaway schema that leaves existing data alone
