# 01: Sign up, log in, log out

**What to build:** `npm install`, `npm run build` and `npm start` run the app: one Node.js server that prepares its own tables and serves the API and the user interface. A visitor can sign up with name, email and password, log in and log out. This ticket also starts the API test setup against a real PostgreSQL.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [x] The server reads `DATABASE_URL` and `PORT` (3000 when unset), and starts on both an empty and an already prepared database using numbered migrations
- [x] `POST /api/signup`, `POST /api/login`, `POST /api/logout` and `GET /api/me` behave as in the spec
- [x] Emails are unique and matched regardless of letter case; a taken email gets 409
- [x] Passwords need at least 8 characters and are stored only as salted hashes
- [x] Sessions are kept in PostgreSQL, last 30 days and are deleted on logout; a wrong email or password, or a missing or expired session, gets 401
- [x] The cookie is `HttpOnly` and `SameSite=Lax`, and `Secure` only when the request arrives over HTTPS, including through a proxy that says so
- [x] Errors have a fitting status code and the body `{ "error": ... }`
- [x] The log in / sign up screen shows errors in plain words, and an ended session returns the User to it
- [x] API tests cover the above
