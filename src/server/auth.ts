import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type pg from "pg";
import type { User } from "../shared/types.js";
import { HttpError } from "./errors.js";
import { attemptLimit } from "./limits.js";
import { emailAddress, line, newPassword, object, text } from "./input.js";

const derive = promisify<string, Buffer, number, Buffer>(scrypt);
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const COOKIE = "session";

declare module "fastify" {
  interface FastifyRequest {
    user: User;
  }
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(password, salt, 64)).toString("hex")}`;
}

async function passwordMatches(password: string, stored: string): Promise<boolean> {
  const [salt, hash] = stored.split(":").map((part) => Buffer.from(part, "hex"));
  return timingSafeEqual(await derive(password, salt, hash.length), hash);
}

const tokenHash = (token: string) => createHash("sha256").update(token).digest();

async function startSession(pool: pg.Pool, reply: FastifyReply, userId: number) {
  const token = randomBytes(32).toString("base64url");
  await pool.query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)", [
    tokenHash(token),
    userId,
    new Date(Date.now() + SESSION_MS),
  ]);
  reply.setCookie(COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    // The host in front provides HTTPS and says so in this header.
    secure: reply.request.protocol === "https" || reply.request.headers["x-forwarded-proto"] === "https",
    maxAge: SESSION_MS / 1000,
  });
}

/** Sets `request.user` from the session cookie, or answers 401. */
export function requireLogin(pool: pg.Pool) {
  return async (request: FastifyRequest) => {
    const token = request.cookies[COOKIE];
    const { rows } = token
      ? await pool.query<User>(
          `select u.id, u.name, u.email from sessions s join users u on u.id = s.user_id
           where s.token_hash = $1 and s.expires_at > $2`,
          [tokenHash(token), new Date()],
        )
      : { rows: [] };
    if (!rows[0]) throw new HttpError(401, "Log in first");
    request.user = rows[0];
  };
}

const MINUTE = 60_000;

export async function authRoutes(app: FastifyInstance, pool: pg.Pool, signupLimit: number) {
  const logins = attemptLimit(10, 15 * MINUTE);
  const signups = attemptLimit(signupLimit, 60 * MINUTE);
  // Checked for an unknown email too, so that it takes as long as a wrong password.
  const nobody = await hashPassword(randomBytes(16).toString("hex"));

  app.post("/api/signup", async (request, reply) => {
    const body = object(request.body);
    const name = line(body.name, "Name", 100);
    const email = emailAddress(body.email);
    if (!/^[^@\s]+@[^@\s]+$/.test(email)) throw new HttpError(400, "That is not an email address");
    const password = newPassword(body.password);
    if (!signups.take(request.ip)) throw new HttpError(429, "Too many sign-ups. Try again later");

    const { rows } = await pool.query<User>(
      `insert into users (name, email, password_hash) values ($1, $2, $3)
       on conflict (email) do nothing returning id, name, email`,
      [name, email, await hashPassword(password)],
    );
    if (!rows[0]) throw new HttpError(409, "There is already an account for this email");
    await startSession(pool, reply, rows[0].id);
    return reply.code(201).send(rows[0]);
  });

  app.post("/api/login", async (request, reply) => {
    const body = object(request.body);
    const email = emailAddress(body.email);
    const password = text(body.password, "Password");

    const attempt = `${request.ip} ${email}`;
    if (!logins.take(attempt)) throw new HttpError(429, "Too many failed logins. Try again in a while");

    const { rows } = await pool.query("select id, name, email, password_hash from users where email = $1", [email]);
    const matches = await passwordMatches(password, rows[0]?.password_hash ?? nobody);
    if (!rows[0] || !matches) throw new HttpError(401, "Wrong email or password");

    logins.giveBack(attempt);

    await startSession(pool, reply, rows[0].id);
    return { id: rows[0].id, name: rows[0].name, email: rows[0].email };
  });

  app.post("/api/logout", { preHandler: requireLogin(pool) }, async (request, reply) => {
    await pool.query("delete from sessions where token_hash = $1", [tokenHash(request.cookies[COOKIE]!)]);
    return reply.clearCookie(COOKIE, { path: "/" }).code(204).send();
  });

  app.get("/api/me", { preHandler: requireLogin(pool) }, async (request) => request.user);
}
