import { createHash, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { User } from "../shared/types.js";
import type { Database, Query } from "./db.js";
import { HttpError } from "./errors.js";

const COOKIE = "session";
const LIFETIME_SECONDS = 30 * 24 * 60 * 60;
const hash = (token: string) => createHash("sha256").update(token).digest();

const cookieOptions = (request: FastifyRequest) =>
  ({ path: "/", httpOnly: true, sameSite: "lax", secure: request.protocol === "https" }) as const;

/** Stores a new session and returns its token, which only the browser keeps. */
export async function createSession(query: Query, userId: number): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await query("DELETE FROM sessions WHERE expires_at <= now()");
  await query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))",
    [hash(token), userId, LIFETIME_SECONDS],
  );
  return token;
}

export function sendSession(request: FastifyRequest, reply: FastifyReply, token: string) {
  reply.setCookie(COOKIE, token, { ...cookieOptions(request), maxAge: LIFETIME_SECONDS });
}

export async function endSession(db: Database, request: FastifyRequest, reply: FastifyReply) {
  const token = request.cookies[COOKIE];
  if (token) await db.query("DELETE FROM sessions WHERE token_hash = $1", [hash(token)]);
  reply.clearCookie(COOKIE, cookieOptions(request));
}

export async function requireUser(db: Database, request: FastifyRequest): Promise<User> {
  const token = request.cookies[COOKIE];
  if (token) {
    const [user] = await db.query<User>(
      `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [hash(token)],
    );
    if (user) return user;
  }
  throw new HttpError(401, "You are not logged in");
}
