import type { FastifyInstance } from "fastify";
import pg from "pg";
import type { User } from "../../shared/types.js";
import { userColumns } from "../columns.js";
import type { Database } from "../db.js";
import { HttpError, withoutMaybeSaved } from "../errors.js";
import { body, text } from "../schema.js";
import { hashPassword, verifyPassword } from "./password.js";
import { createLoginPause } from "./pause.js";
import { createSession, endSession, requireSession, setSessionCookie } from "./sessions.js";

interface SignUp {
  name: string;
  email: string;
  password: string;
}

interface Login {
  email: string;
  password: string;
}

interface Account {
  /** The email in the case that tells users apart. */
  key: string;
  user: User | null;
  passwordHash: string | null;
}

type LoginPause = ReturnType<typeof createLoginPause>;

// The longest possible address, which the unique index can also hold.
export const email = { ...text, maxLength: 320 };

export function accountRoutes(app: FastifyInstance, database: Database, pause: LoginPause): void {
  app.post<{ Body: SignUp }>(
    "/api/signup",
    {
      schema: body(["name", "email", "password"], {
        name: text,
        email,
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

  app.post<{ Body: Login }>(
    "/api/login",
    { schema: body(["email", "password"], { email, password: { type: "string", minLength: 1 } }) },
    async (request, reply) => {
      const found = await database.transaction(async (db) => {
        // The database folds the case of the key as it does to find the user,
        // so that no other spelling of an email gets a count of its own.
        const result = await db.query<Account>(
          `SELECT given.email AS key, u.password_hash AS "passwordHash",
             CASE WHEN u.id IS NOT NULL
               THEN json_build_object('id', u.id, 'name', u.name, 'email', u.email) END AS "user"
           FROM (SELECT lower($1::text) AS email) given LEFT JOIN users u ON lower(u.email) = given.email`,
          [request.body.email.trim()],
        );
        return result.rows[0]!;
      }, "READ ONLY");
      const { key, user, passwordHash } = found;
      const right = await pause(JSON.stringify([request.ip, key]), async () =>
        (await verifyPassword(request.body.password, passwordHash)) && user ? user : undefined,
      );
      if (!right) throw new HttpError(401, "Wrong email or password");
      const token = await database.transaction((db) => createSession(db, right.id)).catch(withoutMaybeSaved);
      setSessionCookie(request, reply, token);
      return right;
    },
  );

  app.post("/api/logout", async (request, reply) => {
    await endSession(database, request, reply);
    return reply.code(204).send();
  });

  app.get("/api/me", { onRequest: requireSession(database) }, async (request) => request.user);
}
