import type { FastifyInstance } from "fastify";
import type { Database } from "../db.js";
import { HttpError } from "../errors.js";
import { hashPassword, noAccountHash, verifyPassword } from "../passwords.js";
import { createSession, endSession, requireUser, sendSession } from "../sessions.js";
import * as valid from "../validate.js";

const WINDOW = "15 minutes";

/**
 * Counts a login try as a failure before the password is checked, so that tries
 * sent at once cannot pass the limit. A right password takes the count back.
 */
function reserveAttempt(db: Database, email: string, maxFailures: number) {
  return db.transaction(async (query) => {
    await query("SELECT pg_advisory_xact_lock(hashtext('login ' || lower($1)))", [email]);
    await query(`DELETE FROM login_failures WHERE failed_at <= now() - interval '${WINDOW}'`);
    const [{ count }] = await query("SELECT count(*)::int AS count FROM login_failures WHERE email = lower($1)", [email]);
    if (count >= maxFailures) throw new HttpError(429, "Too many failed logins. Try again in 15 minutes.");
    const [attempt] = await query("INSERT INTO login_failures (email) VALUES (lower($1)) RETURNING id", [email]);
    return attempt.id as string;
  });
}

export function accountRoutes(app: FastifyInstance, db: Database, loginMaxFailures: number) {
  app.post("/api/signup", async (request, reply) => {
    const body = valid.bodyOf(request.body);
    const name = valid.name(body.name);
    const email = valid.email(body.email);
    const passwordHash = await hashPassword(valid.password(body.password));
    const { user, token } = await db.transaction(async (query) => {
      const [user] = await query(
        `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
         ON CONFLICT (lower(email)) DO NOTHING RETURNING id, name, email`,
        [name, email, passwordHash],
      );
      if (!user) throw new HttpError(409, "That email is already registered");
      return { user, token: await createSession(query, user.id) };
    });
    sendSession(request, reply, token);
    return reply.code(201).send(user);
  });

  app.post("/api/login", async (request, reply) => {
    const body = valid.bodyOf(request.body);
    const email = valid.email(body.email);
    // No minimum here: a short password is simply a wrong one.
    const password = valid.text(body.password, "Password", { max: 200, trim: false });
    const attempt = await reserveAttempt(db, email, loginMaxFailures);
    const [found] = await db.query("SELECT id, name, email, password_hash FROM users WHERE lower(email) = lower($1)", [email]);
    const matches = await verifyPassword(password, found?.password_hash ?? (await noAccountHash));
    if (!found || !matches) throw new HttpError(401, "Wrong email or password");
    const token = await db.transaction(async (query) => {
      await query("DELETE FROM login_failures WHERE id = $1", [attempt]);
      return createSession(query, found.id);
    });
    sendSession(request, reply, token);
    return { id: found.id, name: found.name, email: found.email };
  });

  app.post("/api/logout", async (request, reply) => {
    await endSession(db, request, reply);
    return reply.code(204).send();
  });

  app.get("/api/me", (request) => requireUser(db, request));
}
