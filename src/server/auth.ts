import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { HttpError } from "./errors.js";
import { email, fields, isStorable, newPassword, requiredText } from "./input.js";
import { hashPassword, verifyPassword } from "./passwords.js";
import type { SessionStore, User } from "./sessions.js";

export function authRoutes(app: FastifyInstance, pool: pg.Pool, sessionStore: SessionStore) {
  app.post("/api/signup", async (request, reply) => {
    const body = fields(request.body);
    const name = requiredText(body.name, "Name");
    const address = email(body.email);
    const password = newPassword(body.password);

    // The unique index on lower(email) decides, so simultaneous sign ups can't both win.
    const { rows } = await pool.query<User>(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT ((lower(email))) DO NOTHING
       RETURNING id, name, email`,
      [name, address, await hashPassword(password)],
    );
    const user = rows[0];
    if (!user) throw new HttpError(409, "That email is already taken. Log in instead.");
    await sessionStore.start(request, reply, user.id);
    return reply.code(201).send(user);
  });

  app.post("/api/login", async (request, reply) => {
    const body = fields(request.body);
    const found = await findByCredentials(body.email, body.password);
    if (!found) throw new HttpError(401, "Wrong email or password");
    await sessionStore.start(request, reply, found.id);
    return found;
  });

  async function findByCredentials(address: unknown, password: unknown): Promise<User | undefined> {
    if (typeof address !== "string" || typeof password !== "string" || !isStorable(address)) return;
    const { rows } = await pool.query<User & { password_hash: string }>(
      "SELECT id, name, email, password_hash FROM users WHERE lower(email) = lower($1)",
      [address.trim()],
    );
    if (!rows[0] || !(await verifyPassword(password, rows[0].password_hash))) return;
    const { id, name, email } = rows[0];
    return { id, name, email };
  }

  app.post("/api/logout", async (request, reply) => {
    await sessionStore.requireUser(request);
    await sessionStore.end(request, reply);
    return reply.code(204).send();
  });

  app.get("/api/me", (request) => sessionStore.requireUser(request));
}
