import { createHash, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type pg from "pg";
import { HttpError } from "./errors.js";

const COOKIE = "session";
const LIFETIME_SECONDS = 30 * 24 * 60 * 60;

export interface User {
  id: number;
  name: string;
  email: string;
}

// Only a hash is stored, so a copy of the table does not let anyone log in.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

const cookieOptions = (request: FastifyRequest) =>
  ({ path: "/", httpOnly: true, sameSite: "lax", secure: request.protocol === "https" }) as const;

export async function logIn(pool: pg.Pool, request: FastifyRequest, reply: FastifyReply, userId: number) {
  const token = randomBytes(32).toString("base64url");
  // Expiry is set and checked against this server's clock only.
  const now = Date.now();
  await pool.query("DELETE FROM sessions WHERE expires_at <= $1", [new Date(now)]);
  await pool.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)",
    [hashToken(token), userId, new Date(now + LIFETIME_SECONDS * 1000)],
  );
  reply.setCookie(COOKIE, token, { ...cookieOptions(request), maxAge: LIFETIME_SECONDS });
}

export async function logOut(pool: pg.Pool, request: FastifyRequest, reply: FastifyReply) {
  const token = request.cookies[COOKIE];
  if (token) await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
  reply.clearCookie(COOKIE, cookieOptions(request));
}

/** The User behind a request. Every route that needs a login goes through this. */
export async function requireUser(pool: pg.Pool, request: FastifyRequest): Promise<User> {
  const token = request.cookies[COOKIE];
  if (token) {
    const { rows } = await pool.query<User>(
      `SELECT users.id, users.name, users.email
       FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = $1 AND sessions.expires_at > $2`,
      [hashToken(token), new Date()],
    );
    if (rows[0]) return rows[0];
  }
  throw new HttpError(401, "You are not logged in");
}
