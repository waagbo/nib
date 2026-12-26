import { createHash, randomBytes } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { User } from "../../shared/types.js";
import { userColumns } from "../columns.js";
import type { Database, Queryable } from "../db.js";
import { HttpError, withoutMaybeSaved } from "../errors.js";

const cookieName = "session";
/** A session ends after this long without use. */
const lifetimeDays = 30;

declare module "fastify" {
  interface FastifyRequest {
    /** Set on routes that use `requireSession`. */
    user: User;
    /** The session that this request has to do with, until it is answered. */
    heldSession?: { token: string; state: SessionState; renew: boolean };
  }
}

interface SessionState {
  /** Requests of this session that are not yet answered. */
  requests: number;
  /** A logout has begun: no answer may set this session's cookie again. */
  ended: boolean;
}

/** The sessions with a request under way, by token. */
const underWay = new Map<string, SessionState>();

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

function holdSession(request: FastifyRequest, token: string) {
  const state = underWay.get(token) ?? { requests: 0, ended: false };
  underWay.set(token, state);
  state.requests++;
  return (request.heldSession = { token, state, renew: false as boolean });
}

/**
 * An `onSend` hook. It renews the cookie only now, as the answer goes out, so
 * that a request that a logout has overtaken does not bring the cookie back.
 */
export function renewSessionCookie(
  request: FastifyRequest,
  reply: FastifyReply,
  payload: unknown,
  done: (error: null, payload: unknown) => void,
): void {
  const held = request.heldSession;
  if (held) {
    request.heldSession = undefined;
    if (held.renew && !held.state.ended) setSessionCookie(request, reply, held.token);
    if (--held.state.requests === 0) underWay.delete(held.token);
  }
  done(null, payload);
}

/** Ends the session that the request's cookie names, if it has one. */
export async function endSession(database: Database, request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const token = request.cookies[cookieName];
  // Without a cookie, leave the browser's alone: another site can send this request.
  if (!token) return;
  // Before the database is asked: it may end the session and not say so.
  holdSession(request, token).state.ended = true;
  await database.transaction((db) => db.query("DELETE FROM sessions WHERE token_hash = $1", [hash(token)]));
  reply.clearCookie(cookieName, { path: "/" });
}

/**
 * An `onRequest` hook: it answers 401 before the request is looked at.
 * Each use renews the session, in the database and in the cookie.
 */
export function requireSession(database: Database) {
  return async (request: FastifyRequest) => {
    const token = request.cookies[cookieName];
    // Held before the look-up, so that a logout in between is not missed.
    const held = token ? holdSession(request, token) : undefined;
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
          .catch(withoutMaybeSaved)
      : undefined;
    if (!user) throw new HttpError(401, "Not logged in");
    held!.renew = true;
    request.user = user;
  };
}
