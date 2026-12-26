# Tech stack

`docs/design.md` fixes TypeScript for server and browser code, one Node.js server for both the API and the user interface, PostgreSQL as the only data store, and `npm install`, `npm run build` and `npm start` to run it. Within that we chose a small, widely used stack, listed below.

| Area | Choice | Reason |
| --- | --- | --- |
| Hosting | One container image that takes `DATABASE_URL` and `PORT`; no provider chosen yet | Runs on any container host, so the provider can be chosen later |
| Login | Our own email and password, no outside identity service | The design asks only for this, and it adds no outside dependency |
| Sessions | Stored in PostgreSQL | Logging out ends the session on the server |
| Password hashing | `scrypt` from [`node:crypto`](https://nodejs.org/docs/latest-v22.x/api/crypto.html#cryptoscryptpassword-salt-keylen-options-callback) | No extra or native dependency |
| Database access | `pg` with hand-written SQL, no ORM | The data model is small. The cost: query results are not checked against the database by type |
| Table changes | Numbered SQL files that the server applies when it starts | The design has the server prepare its own tables |
| Node.js | 22 | The installed version. Its [support ends on 30 April 2027](https://github.com/nodejs/Release/blob/main/schedule.json), so an upgrade is due before then |
| PostgreSQL | 16 | The installed version, [supported until November 2028](https://www.postgresql.org/support/versioning/) |
| Server framework | Fastify | Request validation by schema is built in |
| UI framework | React, built with Vite | Widely used, and it has the drag and drop library we want |
| Drag and drop | `dnd-kit` | [Has mouse, touch and keyboard input](https://github.com/clauderic/dnd-kit#readme), which the phone requirement needs |
| Styling | Plain CSS, no component library | A few screens do not justify one. The cost: we build dialogs, menus and form controls ourselves |
| Server tests | Vitest against a real PostgreSQL database | Tests run the same SQL as production |
| Browser tests | Playwright, including a phone-sized screen | Checks drag and drop and the phone layout in a real browser |
