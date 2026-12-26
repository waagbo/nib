import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import type { User } from "../shared/types.js";
import type { Db } from "./db.js";
import { HttpError } from "./http.js";

const COOKIE = "session";
const SESSION_DAYS = 30;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(password, salt)).toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(":");
  return timingSafeEqual(await derive(password, Buffer.from(salt!, "hex")), Buffer.from(key!, "hex"));
}

// Only a hash of the token is stored, so a copy of the database holds no usable logins.
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

function sessionToken(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === COOKIE && value) return value;
  }
  return undefined;
}

function cookieOptions(req: Request) {
  // Behind a proxy that ends TLS, the request itself arrives over plain HTTP.
  const secure = req.secure || req.headers["x-forwarded-proto"] === "https";
  return { httpOnly: true, sameSite: "lax", path: "/", secure } as const;
}

export async function startSession(db: Db, req: Request, res: Response, userId: number): Promise<void> {
  await endSession(db, req);
  await db.query("DELETE FROM sessions WHERE expires_at < now()");
  const token = randomBytes(32).toString("base64url");
  await db.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))",
    [hashToken(token), userId, SESSION_DAYS],
  );
  res.cookie(COOKIE, token, { ...cookieOptions(req), maxAge: SESSION_DAYS * 86_400_000 });
}

export async function endSession(db: Db, req: Request): Promise<void> {
  const token = sessionToken(req);
  if (token) await db.query("DELETE FROM sessions WHERE token_hash = $1", [hashToken(token)]);
}

export function clearCookie(req: Request, res: Response): void {
  res.clearCookie(COOKIE, cookieOptions(req));
}

/** Puts the logged-in user in res.locals.user, or answers 401. */
export function requireUser(db: Db): RequestHandler {
  return async (req, res, next) => {
    const token = sessionToken(req);
    if (token) {
      const { rows } = await db.query<User>(
        `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > now()`,
        [hashToken(token)],
      );
      if (rows[0]) {
        res.locals.user = rows[0];
        return next();
      }
    }
    throw new HttpError(401, "you are not logged in");
  };
}
