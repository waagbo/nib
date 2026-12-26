import express, { type ErrorRequestHandler, type Request, type Response } from 'express';
import type pg from 'pg';
import { LIMITS, type Board, type Card, type List, type User } from '../shared/types.js';
import { clearCookie, endSession, hashPassword, requireUser, startSession, verifyPassword } from './auth.js';
import { BOARD_COLUMNS, CARD_COLUMNS, boardDetail, changeBoard, changeCard, changeList, requireMember } from './boards.js';
import { transaction, type Db } from './db.js';
import { HttpError } from './errors.js';
import * as v from './validate.js';

function body(req: Request): v.Body {
  const value: unknown = req.body;
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(400, 'Send a JSON object, with Content-Type: application/json');
  }
  return value as v.Body;
}

function param(req: Request, name = 'id'): number {
  const raw = String(req.params[name]);
  const value = /^\d+$/.test(raw) ? Number(raw) : NaN;
  if (!v.isId(value)) throw new HttpError(404, 'Not found');
  return value;
}

const me = (res: Response) => res.locals.user as User;

const clamp = (value: number, max: number) => Math.min(value, max);

/** Closes the gap left behind when an item leaves position `from`. */
const closeGap = (db: Db, table: 'lists' | 'cards', parent: number, from: number) =>
  db.query(
    `UPDATE ${table} SET position = position - 1
     WHERE ${table === 'lists' ? 'board_id' : 'list_id'} = $1 AND position > $2`,
    [parent, from],
  );

/** Makes room for an item at position `at`. */
const openGap = (db: Db, table: 'lists' | 'cards', parent: number, at: number) =>
  db.query(
    `UPDATE ${table} SET position = position + 1
     WHERE ${table === 'lists' ? 'board_id' : 'list_id'} = $1 AND position >= $2`,
    [parent, at],
  );

async function count(db: Db, sql: string, id: number): Promise<number> {
  const { rows } = await db.query<{ n: number }>(sql, [id]);
  return rows[0]!.n;
}
const countLists = (db: Db, boardId: number) =>
  count(db, 'SELECT count(*)::int AS n FROM lists WHERE board_id = $1', boardId);
const countCards = (db: Db, listId: number) =>
  count(db, 'SELECT count(*)::int AS n FROM cards WHERE list_id = $1', listId);

/** The card fields present in a request, checked. */
function cardFields(input: v.Body) {
  const fields: Partial<Pick<Card, 'title' | 'description' | 'dueDate' | 'assigneeId'>> = {};
  if (input.title !== undefined) fields.title = v.text(input.title, 'Title', LIMITS.cardTitle);
  if (input.description !== undefined) fields.description = v.description(input.description);
  if (input.dueDate !== undefined) fields.dueDate = v.dueDate(input.dueDate);
  if (input.assigneeId !== undefined) {
    fields.assigneeId = input.assigneeId === null ? null : v.id(input.assigneeId, 'assigneeId');
  }
  return fields;
}

export function api(pool: pg.Pool): express.Router {
  const router = express.Router();
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  router.use(express.json({ limit: '100kb' }));

  router.post('/signup', async (req, res) => {
    const input = body(req);
    const name = v.text(input.name, 'Name', LIMITS.userName);
    const email = v.email(input.email);
    const hash = await hashPassword(v.newPassword(input.password));
    const { rows } = await pool.query<User>(
      `INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3)
       ON CONFLICT (email) DO NOTHING RETURNING id, name, email`,
      [name, email, hash],
    );
    const user = rows[0];
    if (!user) throw new HttpError(409, 'That email is already signed up');
    await startSession(pool, req, res, user.id);
    res.status(201).json(user);
  });

  // Checked when the email is unknown, so that both failures take as long.
  const decoy = hashPassword('decoy password');

  router.post('/login', async (req, res) => {
    const input = body(req);
    const email = v.email(input.email);
    const password = v.password(input.password);
    const { rows } = await pool.query<User & { password_hash: string }>(
      'SELECT id, name, email, password_hash FROM users WHERE email = $1',
      [email],
    );
    const found = rows[0];
    const matches = await verifyPassword(password, found?.password_hash ?? (await decoy));
    if (!found || !matches) throw new HttpError(401, 'Wrong email or password');
    await startSession(pool, req, res, found.id);
    res.json({ id: found.id, name: found.name, email: found.email } satisfies User);
  });

  router.post('/logout', async (req, res) => {
    await endSession(pool, req);
    clearCookie(req, res);
    res.sendStatus(204);
  });

  // Everything below needs a logged-in user.
  router.use(requireUser(pool));

  router.get('/me', (_req, res) => {
    res.json(me(res));
  });

  router.get('/boards', async (_req, res) => {
    const { rows } = await pool.query<Board>(
      `SELECT ${BOARD_COLUMNS} FROM boards b JOIN board_members m ON m.board_id = b.id
       WHERE m.user_id = $1 ORDER BY lower(b.name), b.id`,
      [me(res).id],
    );
    res.json(rows);
  });

  router.post('/boards', async (req, res) => {
    const name = v.text(body(req).name, 'Name', LIMITS.boardName);
    const userId = me(res).id;
    const board = await transaction(pool, async (db) => {
      const { rows } = await db.query<Board>(
        `INSERT INTO boards AS b (name, owner_id) VALUES ($1, $2) RETURNING ${BOARD_COLUMNS}`,
        [name, userId],
      );
      await db.query('INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)', [rows[0]!.id, userId]);
      return rows[0]!;
    });
    res.status(201).json(board);
  });

  router.get('/boards/:id', async (req, res) => {
    res.json(await boardDetail(pool, param(req), me(res).id));
  });

  router.patch('/boards/:id', async (req, res) => {
    const boardId = param(req);
    const name = v.text(body(req).name, 'Name', LIMITS.boardName);
    const board = await changeBoard(pool, boardId, me(res).id, async (db, current) => {
      await db.query('UPDATE boards SET name = $2 WHERE id = $1', [boardId, name]);
      return { ...current, name };
    });
    res.json(board);
  });

  router.delete('/boards/:id', async (req, res) => {
    const boardId = param(req);
    const userId = me(res).id;
    await changeBoard(pool, boardId, userId, async (db, board) => {
      if (board.ownerId !== userId) throw new HttpError(403, 'Only the owner can delete the board');
      await db.query('DELETE FROM boards WHERE id = $1', [boardId]);
    });
    res.sendStatus(204);
  });

  router.post('/boards/:id/members', async (req, res) => {
    const boardId = param(req);
    const userId = me(res).id;
    const email = v.email(body(req).email);
    const member = await changeBoard(pool, boardId, userId, async (db, board) => {
      if (board.ownerId !== userId) throw new HttpError(403, 'Only the owner can invite people');
      const { rows } = await db.query<User>('SELECT id, name, email FROM users WHERE email = $1', [email]);
      if (!rows[0]) throw new HttpError(404, 'Nobody has signed up with that email');
      const added = await db.query(
        'INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [boardId, rows[0].id],
      );
      if (!added.rowCount) throw new HttpError(409, 'That person is already a member');
      return rows[0];
    });
    res.status(201).json(member);
  });

  router.delete('/boards/:id/members/:userId', async (req, res) => {
    const boardId = param(req);
    const memberId = param(req, 'userId');
    const userId = me(res).id;
    await changeBoard(pool, boardId, userId, async (db, board) => {
      // The owner can remove anyone else; other members can only leave.
      if (board.ownerId !== userId && memberId !== userId) {
        throw new HttpError(403, 'Only the owner can remove other people');
      }
      if (memberId === board.ownerId) throw new HttpError(400, 'The owner cannot be removed');
      const removed = await db.query('DELETE FROM board_members WHERE board_id = $1 AND user_id = $2', [
        boardId,
        memberId,
      ]);
      if (!removed.rowCount) throw new HttpError(404, 'That person is not a member');
      await db.query(
        `UPDATE cards SET assignee_id = NULL
         WHERE assignee_id = $2 AND list_id IN (SELECT id FROM lists WHERE board_id = $1)`,
        [boardId, memberId],
      );
    });
    res.sendStatus(204);
  });

  router.post('/boards/:id/lists', async (req, res) => {
    const boardId = param(req);
    const name = v.text(body(req).name, 'Name', LIMITS.listName);
    const list = await changeBoard(pool, boardId, me(res).id, async (db) => {
      const { rows } = await db.query<List>(
        'INSERT INTO lists (board_id, name, position) VALUES ($1, $2, $3) RETURNING id, name, position',
        [boardId, name, await countLists(db, boardId)],
      );
      return rows[0]!;
    });
    res.status(201).json(list);
  });

  router.patch('/lists/:id', async (req, res) => {
    const listId = param(req);
    const input = body(req);
    const name = input.name === undefined ? undefined : v.text(input.name, 'Name', LIMITS.listName);
    const position = input.position === undefined ? undefined : v.position(input.position);
    if (name === undefined && position === undefined) {
      throw new HttpError(400, 'Send a name or a position');
    }
    const list = await changeList(pool, listId, me(res).id, async (db, current, boardId) => {
      let target = current.position;
      if (position !== undefined) {
        target = clamp(position, (await countLists(db, boardId)) - 1);
        await closeGap(db, 'lists', boardId, current.position);
        // The list itself may have just shifted; it gets its final position below.
        await openGap(db, 'lists', boardId, target);
      }
      const { rows } = await db.query<List>(
        'UPDATE lists SET name = $2, position = $3 WHERE id = $1 RETURNING id, name, position',
        [listId, name ?? current.name, target],
      );
      return rows[0]!;
    });
    res.json(list);
  });

  router.delete('/lists/:id', async (req, res) => {
    const listId = param(req);
    await changeList(pool, listId, me(res).id, async (db, list, boardId) => {
      await db.query('DELETE FROM lists WHERE id = $1', [listId]);
      await closeGap(db, 'lists', boardId, list.position);
    });
    res.sendStatus(204);
  });

  router.post('/lists/:id/cards', async (req, res) => {
    const listId = param(req);
    const input = body(req);
    const fields = cardFields(input);
    const title = v.text(input.title, 'Title', LIMITS.cardTitle);
    const card = await changeList(pool, listId, me(res).id, async (db, _list, boardId) => {
      if (fields.assigneeId != null) await requireMember(db, boardId, fields.assigneeId);
      const { rows } = await db.query<Card>(
        `INSERT INTO cards (list_id, title, description, due_date, assignee_id, position)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING ${CARD_COLUMNS}`,
        [
          listId,
          title,
          fields.description ?? '',
          fields.dueDate ?? null,
          fields.assigneeId ?? null,
          await countCards(db, listId),
        ],
      );
      return rows[0]!;
    });
    res.status(201).json(card);
  });

  router.patch('/cards/:id', async (req, res) => {
    const cardId = param(req);
    const fields = cardFields(body(req));
    const card = await changeCard(pool, cardId, me(res).id, async (db, current, boardId) => {
      if (fields.assigneeId != null) await requireMember(db, boardId, fields.assigneeId);
      const next = { ...current, ...fields };
      const { rows } = await db.query<Card>(
        `UPDATE cards SET title = $2, description = $3, due_date = $4, assignee_id = $5
         WHERE id = $1 RETURNING ${CARD_COLUMNS}`,
        [cardId, next.title, next.description, next.dueDate, next.assigneeId],
      );
      return rows[0]!;
    });
    res.json(card);
  });

  router.post('/cards/:id/move', async (req, res) => {
    const cardId = param(req);
    const input = body(req);
    const listId = v.id(input.listId, 'listId');
    const position = v.position(input.position);
    const card = await changeCard(pool, cardId, me(res).id, async (db, current, boardId) => {
      const target = await db.query('SELECT 1 FROM lists WHERE id = $1 AND board_id = $2', [listId, boardId]);
      if (!target.rowCount) throw new HttpError(400, 'That list is not on this board');
      // The card does not count towards the room in its own list.
      const others = (await countCards(db, listId)) - (listId === current.listId ? 1 : 0);
      const at = clamp(position, others);
      await closeGap(db, 'cards', current.listId, current.position);
      await openGap(db, 'cards', listId, at);
      const { rows } = await db.query<Card>(
        `UPDATE cards SET list_id = $2, position = $3 WHERE id = $1 RETURNING ${CARD_COLUMNS}`,
        [cardId, listId, at],
      );
      return rows[0]!;
    });
    res.json(card);
  });

  router.delete('/cards/:id', async (req, res) => {
    const cardId = param(req);
    await changeCard(pool, cardId, me(res).id, async (db, card) => {
      await db.query('DELETE FROM cards WHERE id = $1', [cardId]);
      await closeGap(db, 'cards', card.listId, card.position);
    });
    res.sendStatus(204);
  });

  router.use(() => {
    throw new HttpError(404, 'Not found');
  });

  const onError: ErrorRequestHandler = (err, _req, res, next) => {
    if (res.headersSent) return next(err);
    // Errors from the body parser carry a status of their own.
    const status: number = err.status >= 400 && err.status < 500 ? err.status : 500;
    let message: string = err.message;
    if (err.type === 'entity.parse.failed') message = 'The body is not valid JSON';
    if (status === 500) {
      console.error(err);
      message = 'Something went wrong on the server';
    }
    res.status(status).json({ error: message });
  };
  router.use(onError);

  return router;
}
