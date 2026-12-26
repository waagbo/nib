import type { FastifyInstance } from "fastify";
import type pg from "pg";
import { HttpError } from "./errors.js";
import { textField } from "./input.js";
import { hashPassword, passwordMatches } from "./passwords.js";
import { logIn, logOut, requireUser, type User } from "./sessions.js";

// Signing up and logging in must agree on these, or a User could not get back in.
const emailField = (body: unknown) => textField(body, "email", { max: 254, trim: true });
const passwordField = (body: unknown, min = 1) => textField(body, "password", { min, max: 200 });

export function authRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.post("/api/signup", async (request, reply) => {
    const name = textField(request.body, "name", { max: 100, trim: true });
    const email = emailField(request.body);
    if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new HttpError(400, "Enter a valid email");
    const password = passwordField(request.body, 8);

    const { rows } = await pool.query<User>(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT ((lower(email))) DO NOTHING
       RETURNING id, name, email`,
      [name, email, await hashPassword(password)],
    );
    if (!rows[0]) throw new HttpError(409, "That email is already in use. Log in instead.");
    const user = rows[0]!;
    await logIn(pool, request, reply, user.id);
    return reply.code(201).send(user);
  });

  app.post("/api/login", async (request, reply) => {
    const email = emailField(request.body);
    const password = passwordField(request.body);

    const { rows } = await pool.query<User & { password_hash: string }>(
      "SELECT id, name, email, password_hash FROM users WHERE lower(email) = lower($1)",
      [email],
    );
    const found = rows[0];
    if (!found || !(await passwordMatches(password, found.password_hash))) {
      throw new HttpError(401, "Wrong email or password");
    }
    const { password_hash: _, ...user } = found;
    await logIn(pool, request, reply, user.id);
    return user;
  });

  app.post("/api/logout", async (request, reply) => {
    await logOut(pool, request, reply);
    return reply.code(204).send();
  });

  app.get("/api/me", (request) => requireUser(pool, request));
}
