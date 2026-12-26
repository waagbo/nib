import { createHash, randomBytes } from "node:crypto";
import type { CookieOptions, Request, Response } from "express";
import type pg from "pg";
import { ApiError } from "./errors.js";

const cookieName = "session";
const lifetimeMs = 30 * 24 * 60 * 60 * 1000;

export interface User {
  id: number;
  name: string;
  email: string;
}

export function sessions(pool: pg.Pool) {
  /** Ends the session the request came with, if any. */
  async function deleteSession(req: Request) {
    const token = readToken(req);
    if (token) await pool.query("delete from sessions where token_hash = $1", [hash(token)]);
  }

  return {
    async start(req: Request, res: Response, userId: number) {
      await deleteSession(req);
      await pool.query("delete from sessions where expires_at <= now()");
      const token = randomBytes(32).toString("base64url");
      await pool.query("insert into sessions (token_hash, user_id, expires_at) values ($1, $2, $3)", [
        hash(token),
        userId,
        new Date(Date.now() + lifetimeMs),
      ]);
      res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: lifetimeMs });
    },

    async end(req: Request, res: Response) {
      await deleteSession(req);
      res.clearCookie(cookieName, cookieOptions(req));
    },

    /** The logged-in User. Throws a 401 when there is none. */
    async requireUser(req: Request): Promise<User> {
      const token = readToken(req);
      if (token) {
        const { rows } = await pool.query<User>(
          `select users.id, users.name, users.email
             from sessions join users on users.id = sessions.user_id
            where sessions.token_hash = $1 and sessions.expires_at > now()`,
          [hash(token)],
        );
        if (rows[0]) return rows[0];
      }
      throw new ApiError(401, "You are not logged in");
    },
  };
}

function cookieOptions(req: Request): CookieOptions {
  return { httpOnly: true, sameSite: "lax", secure: req.secure, path: "/" };
}

function readToken(req: Request): string | undefined {
  for (const part of req.headers.cookie?.split(";") ?? []) {
    const [name, value] = part.trim().split("=");
    if (name === cookieName) return value;
  }
}

function hash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
