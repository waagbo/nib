import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { Router, type Request, type RequestHandler, type Response } from "express";
import { limits, type User } from "../shared/types.js";
import type { Db } from "./db.js";
import { HttpError } from "./errors.js";
import * as input from "./input.js";

const cookieName = "session";
const sessionSeconds = 30 * 24 * 60 * 60;

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt = "", key = ""] = stored.split(":");
  const expected = Buffer.from(key, "hex");
  const actual = await derive(password, Buffer.from(salt, "hex"));
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// Checked when the email is unknown, so that both failures take as long.
const noUserHash = hashPassword(randomBytes(16).toString("hex"));

const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");

function readToken(req: Request): string | undefined {
  for (const part of (req.headers.cookie ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === cookieName && value) return value;
  }
  return undefined;
}

function cookieOptions(req: Request) {
  // A proxy that ends TLS in front of the server says so in this header.
  const secure = req.secure || req.headers["x-forwarded-proto"] === "https";
  return { httpOnly: true, sameSite: "lax", secure, path: "/" } as const;
}

async function startSession(db: Db, req: Request, res: Response, userId: number): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  await db.query("DELETE FROM sessions WHERE expires_at < now()");
  await db.query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(secs => $3))",
    [tokenHash(token), userId, sessionSeconds],
  );
  res.cookie(cookieName, token, { ...cookieOptions(req), maxAge: sessionSeconds * 1000 });
}

/** Lets only signed-in requests through, and puts the user in res.locals. */
export function requireUser(db: Db): RequestHandler {
  return async (req, res, next) => {
    const token = readToken(req);
    const found = token
      ? await db.query<User>(
          `SELECT u.id, u.name, u.email FROM sessions s JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = $1 AND s.expires_at > now()`,
          [tokenHash(token)],
        )
      : undefined;
    const user = found?.rows[0];
    if (!user) throw new HttpError(401, "Log in first");
    res.locals.user = user;
    next();
  };
}

export const currentUser = (res: Response): User => res.locals.user as User;

export function authRoutes(db: Db): Router {
  const router = Router();

  router.post("/signup", async (req, res) => {
    const data = input.body(req.body);
    const name = input.text(data.name, "name", limits.name);
    const email = input.email(data.email);
    const hash = await hashPassword(input.newPassword(data.password));
    const inserted = await db.query<User>(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, name, email`,
      [name, email, hash],
    );
    const user = inserted.rows[0];
    if (!user) throw new HttpError(409, "That email is already signed up");
    await startSession(db, req, res, user.id);
    res.status(201).json(user);
  });

  router.post("/login", async (req, res) => {
    const data = input.body(req.body);
    const email = input.email(data.email);
    const password = input.password(data.password);
    const found = await db.query<User & { password_hash: string }>(
      "SELECT id, name, email, password_hash FROM users WHERE email = $1",
      [email],
    );
    const row = found.rows[0];
    const right = await verifyPassword(password, row?.password_hash ?? (await noUserHash));
    if (!row || !right) throw new HttpError(401, "Wrong email or password");
    await startSession(db, req, res, row.id);
    res.json({ id: row.id, name: row.name, email: row.email } satisfies User);
  });

  router.post("/logout", async (req, res) => {
    const token = readToken(req);
    if (token) await db.query("DELETE FROM sessions WHERE token_hash = $1", [tokenHash(token)]);
    res.clearCookie(cookieName, cookieOptions(req));
    res.status(204).end();
  });

  router.get("/me", requireUser(db), (_req, res) => {
    res.json(currentUser(res));
  });

  return router;
}
