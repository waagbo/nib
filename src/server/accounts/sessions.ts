import { createHash, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { User } from "../../shared/types.js";
import { userColumns } from "../columns.js";
import type { Database, Queryable } from "../db.js";
import { HttpError, nothingAsked } from "../errors.js";

const cookieName = "session";
/** A session ends after this long without use. */
const lifetimeDays = 30;

declare module "fastify" {
  interface FastifyRequest {
    /** Set on routes that use `requireSession`. */
    user: User;
  }
}

// The database keeps only a hash, so a copy of it cannot be used to log in.
const hash = (token: string) => createHash("sha256").update(token).digest("base64url");

export async function createSession(db: Queryable, userId: number): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await db.query("INSERT INTO sessions (token_hash, user_id) VALUES ($1, $2)", [hash(token), userId]);
  return token;
}

export function setSessionCookie(request: FastifyRequest, reply: FastifyReply, token: string): void {
  // Behind a proxy that ends HTTPS, only this header tells. A visitor who
  // fakes it changes nothing but their own cookie.
  const forwarded = String(request.headers["x-forwarded-proto"] ?? "").split(",")[0]!.trim();
  reply.setCookie(cookieName, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: request.protocol === "https" || forwarded === "https",
    maxAge: lifetimeDays * 24 * 60 * 60,
  });
}

/** Ends the session that the request's cookie names, if it has one. */
export async function endSession(database: Database, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const token = request.cookies[cookieName];
  // Without a cookie, leave the browser's alone: another site can send this request.
  if (!token) return;
  await database.transaction((db) => db.query("DELETE FROM sessions WHERE token_hash = $1", [hash(token)]));
  reply.clearCookie(cookieName, { path: "/" });
}

/**
 * An `onRequest` hook: it answers 401 before the request is looked at.
 * Each use renews the session, in the database and in the cookie.
 */
export function requireSession(database: Database) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const token = request.cookies[cookieName];
    const user = token
      ? await database
          .transaction(async (db) => {
            const result = await db.query<User>(
              `UPDATE sessions s SET last_used_at = now() FROM users u
               WHERE u.id = s.user_id AND s.token_hash = $1 AND s.last_used_at > now() - make_interval(days => $2)
               RETURNING ${userColumns}`,
              [hash(token), lifetimeDays],
            );
            return result.rows[0];
          })
          .catch(nothingAsked)
      : undefined;
    if (!user) throw new HttpError(401, "Not logged in");
    setSessionCookie(request, reply, token!);
    request.user = user;
  };
}
