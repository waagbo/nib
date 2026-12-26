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

// Only a hash of the token is stored, so a copy of the database can't be used to log in.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

// request.protocol reports the hop nearest to us; behind a chain of proxies the browser's is the first.
function arrivedOverHttps(request: FastifyRequest) {
  const forwarded = request.headers["x-forwarded-proto"]?.toString().split(",")[0]?.trim();
  return (forwarded || request.protocol) === "https";
}

export type SessionStore = ReturnType<typeof sessions>;

export function sessions(pool: pg.Pool, now: () => Date) {
  const cookieOptions = (request: FastifyRequest) => ({
    path: "/",
    httpOnly: true,
    sameSite: "lax" as const,
    secure: arrivedOverHttps(request),
  });

  return {
    async start(request: FastifyRequest, reply: FastifyReply, userId: number) {
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(now().getTime() + LIFETIME_SECONDS * 1000);
      await pool.query("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)", [
        hashToken(token),
        userId,
        expiresAt,
      ]);
      reply.setCookie(COOKIE, token, { ...cookieOptions(request), maxAge: LIFETIME_SECONDS });
    },

    /** The logged-in User. Throws 401 when the session is missing, ended or expired. */
    async requireUser(request: FastifyRequest): Promise<User> {
      const token = request.cookies[COOKIE];
      if (token) {
        const { rows } = await pool.query<User>(
          `SELECT users.id, users.name, users.email
             FROM sessions JOIN users ON users.id = sessions.user_id
            WHERE sessions.token_hash = $1 AND sessions.expires_at > $2`,
          [hashToken(token), now()],
        );
        if (rows[0]) return rows[0];
      }
      throw new HttpError(401, "You are not logged in");
    },

    async end(request: FastifyRequest, reply: FastifyReply) {
      const token = request.cookies[COOKIE];
      if (token) await pool.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
      reply.clearCookie(COOKIE, cookieOptions(request));
    },
  };
}
