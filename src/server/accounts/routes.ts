import type { FastifyInstance } from "fastify";
import pg from "pg";
import type { User } from "../../shared/types.js";
import { userColumns } from "../columns.js";
import type { Database } from "../db.js";
import { HttpError } from "../errors.js";
import { body, text } from "../schema.js";
import { hashPassword } from "./password.js";
import { createSession, requireSession, setSessionCookie } from "./sessions.js";

interface SignUp {
  name: string;
  email: string;
  password: string;
}

export function accountRoutes(app: FastifyInstance, database: Database): void {
  app.post<{ Body: SignUp }>(
    "/api/signup",
    {
      schema: body(["name", "email", "password"], {
        name: text,
        // The longest possible address, which the unique index can also hold.
        email: { ...text, maxLength: 320 },
        password: { type: "string", minLength: 8 },
      }),
    },
    async (request, reply) => {
      const { name, email, password } = request.body;
      const passwordHash = await hashPassword(password);
      const { user, token } = await database
        .transaction(async (db) => {
          const inserted = await db.query<User>(
            `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
             RETURNING ${userColumns}`,
            [name.trim(), email.trim(), passwordHash],
          );
          const user = inserted.rows[0]!;
          return { user, token: await createSession(db, user.id) };
        })
        .catch((error: unknown) => {
          if (error instanceof pg.DatabaseError && error.constraint === "users_email") {
            throw new HttpError(409, "That email is already in use");
          }
          throw error;
        });
      setSessionCookie(request, reply, token);
      return reply.code(201).send(user);
    },
  );

  app.get("/api/me", { onRequest: requireSession(database) }, async (request) => request.user);
}
