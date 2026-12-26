import { Router } from "express";
import type pg from "pg";
import { ApiError } from "./errors.js";
import { textField } from "./input.js";
import { hashPassword, verifyPassword } from "./passwords.js";
import { sessions, type User } from "./sessions.js";

export function accountRoutes(pool: pg.Pool) {
  const router = Router();
  const session = sessions(pool);

  router.post("/signup", async (req, res) => {
    const name = textField(req.body, "name").trim();
    const email = textField(req.body, "email").trim();
    const password = textField(req.body, "password");
    if (!name) throw new ApiError(400, "Enter your name");
    // 254 characters is the longest address that can receive mail.
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) throw new ApiError(400, "Enter a valid email address");
    if ([...password].length < 8) throw new ApiError(400, "The password needs at least 8 characters");

    const { rows } = await pool.query<User>(
      `insert into users (name, email, password_hash) values ($1, $2, $3)
       on conflict (lower(email)) do nothing
       returning id, name, email`,
      [name, email, await hashPassword(password)],
    );
    const user = rows[0];
    if (!user) throw new ApiError(409, "That email is already in use");
    await session.start(req, res, user.id);
    res.status(201).json(user);
  });

  router.post("/login", async (req, res) => {
    const email = textField(req.body, "email").trim();
    const password = textField(req.body, "password");
    if (!email || !password) throw new ApiError(400, "Enter your email and password");

    const { rows } = await pool.query<User & { password_hash: string }>(
      "select id, name, email, password_hash from users where lower(email) = lower($1)",
      [email],
    );
    const found = rows[0];
    if (!found || !(await verifyPassword(password, found.password_hash))) {
      throw new ApiError(401, "Wrong email or password");
    }
    await session.start(req, res, found.id);
    res.json({ id: found.id, name: found.name, email: found.email });
  });

  router.post("/logout", async (req, res) => {
    await session.end(req, res);
    res.status(204).end();
  });

  router.get("/me", async (req, res) => {
    res.json(await session.requireUser(req));
  });

  return router;
}
