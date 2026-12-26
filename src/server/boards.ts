import type { FastifyInstance, FastifyRequest } from "fastify";
import type pg from "pg";
import { HttpError } from "./errors.js";
import { email, fields, requiredText } from "./input.js";
import type { SessionStore, User } from "./sessions.js";

interface Board {
  id: number;
  name: string;
  ownerId: number;
}

type BoardRequest = { Params: { id: string } };
type MemberRequest = { Params: { id: string; userId: string } };

const BOARD_COLUMNS = 'boards.id, boards.name, boards.owner_id AS "ownerId"';

/** The id a URL segment names, if it can be one. PostgreSQL would reject anything else as an integer. */
function parseId(segment: string) {
  const id = Number(segment);
  return /^\d+$/.test(segment) && id <= 2 ** 31 - 1 ? id : undefined;
}

// A non-Member gets the same answer as for a Board that was never there.
const notFound = () => new HttpError(404, "That board is no longer available");

export function boardRoutes(app: FastifyInstance, pool: pg.Pool, sessionStore: SessionStore) {
  /** The Board named in the URL, for a logged-in Member of it. Throws 401 or 404 otherwise. */
  async function requireBoard(request: FastifyRequest<BoardRequest>) {
    const user = await sessionStore.requireUser(request);
    const id = parseId(request.params.id);
    if (id === undefined) throw notFound();
    const { rows } = await pool.query<Board>(
      `SELECT ${BOARD_COLUMNS} FROM boards JOIN board_members ON board_members.board_id = boards.id
        WHERE boards.id = $1 AND board_members.user_id = $2`,
      [id, user.id],
    );
    if (!rows[0]) throw notFound();
    return { user, board: rows[0] };
  }

  app.get("/api/boards", async (request) => {
    const user = await sessionStore.requireUser(request);
    const { rows } = await pool.query<Board>(
      `SELECT ${BOARD_COLUMNS} FROM boards JOIN board_members ON board_members.board_id = boards.id
        WHERE board_members.user_id = $1 ORDER BY boards.id`,
      [user.id],
    );
    return rows;
  });

  app.post("/api/boards", async (request, reply) => {
    const user = await sessionStore.requireUser(request);
    const name = requiredText(fields(request.body).name, "Name");
    // One statement, so a Board is never left without its Owner's membership.
    const { rows } = await pool.query<Board>(
      `WITH board AS (INSERT INTO boards (name, owner_id) VALUES ($1, $2) RETURNING *),
            member AS (INSERT INTO board_members (board_id, user_id) SELECT id, owner_id FROM board)
       SELECT ${BOARD_COLUMNS} FROM board AS boards`,
      [name, user.id],
    );
    return reply.code(201).send(rows[0]);
  });

  app.get<BoardRequest>("/api/boards/:id", async (request) => {
    const { board } = await requireBoard(request);
    const { rows: members } = await pool.query<User>(
      `SELECT users.id, users.name, users.email
         FROM board_members JOIN users ON users.id = board_members.user_id
        WHERE board_members.board_id = $1 ORDER BY users.name, users.id`,
      [board.id],
    );
    // Nothing can add a List yet.
    return { ...board, members, lists: [] };
  });

  app.patch<BoardRequest>("/api/boards/:id", async (request) => {
    const { board } = await requireBoard(request);
    const name = requiredText(fields(request.body).name, "Name");
    const { rows } = await pool.query<Board>(`UPDATE boards SET name = $1 WHERE id = $2 RETURNING ${BOARD_COLUMNS}`, [
      name,
      board.id,
    ]);
    // Deleted since we looked.
    if (!rows[0]) throw notFound();
    return rows[0];
  });

  app.post<BoardRequest>("/api/boards/:id/members", async (request, reply) => {
    const { user, board } = await requireBoard(request);
    const { rows } = await pool.query<User>("SELECT id, name, email FROM users WHERE lower(email) = lower($1)", [
      email(fields(request.body).email),
    ]);
    const invited = rows[0];
    if (!invited) throw new HttpError(404, "No User has that email. Ask them to sign up first.");
    // The inviter may have been removed since we looked. Locking their membership in the same
    // statement as the insert means a removal can't slip in between.
    const { rows: results } = await pool.query<{ allowed: boolean; added: boolean }>(
      `WITH inviter AS (SELECT board_id FROM board_members WHERE board_id = $1 AND user_id = $2 FOR KEY SHARE),
            added AS (INSERT INTO board_members (board_id, user_id) SELECT board_id, $3 FROM inviter
                      ON CONFLICT DO NOTHING RETURNING user_id)
       SELECT EXISTS (SELECT FROM inviter) AS allowed, EXISTS (SELECT FROM added) AS added`,
      [board.id, user.id, invited.id],
    );
    const { allowed, added } = results[0]!;
    if (!allowed) throw notFound();
    if (!added) throw new HttpError(409, "They are already a Member of this board");
    return reply.code(201).send(invited);
  });

  // Removing someone, or leaving when it is oneself.
  app.delete<MemberRequest>("/api/boards/:id/members/:userId", async (request, reply) => {
    const { user, board } = await requireBoard(request);
    const userId = parseId(request.params.userId);
    if (userId !== user.id && board.ownerId !== user.id) {
      throw new HttpError(403, "Only the Owner can remove other Members");
    }
    if (userId === board.ownerId) throw new HttpError(403, "The Owner can't leave or be removed");
    const notAMember = new HttpError(404, "They are not a Member of this board");
    if (userId === undefined) throw notAMember;
    const { rowCount } = await pool.query("DELETE FROM board_members WHERE board_id = $1 AND user_id = $2", [
      board.id,
      userId,
    ]);
    if (!rowCount) throw notAMember;
    return reply.code(204).send();
  });

  app.delete<BoardRequest>("/api/boards/:id", async (request, reply) => {
    const { user, board } = await requireBoard(request);
    if (board.ownerId !== user.id) throw new HttpError(403, "Only the Owner can delete this board");
    await pool.query("DELETE FROM boards WHERE id = $1", [board.id]);
    return reply.code(204).send();
  });
}
