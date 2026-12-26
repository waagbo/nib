import { Router } from 'express';
import type { Board, BoardDetail, Card, List, User } from '../shared/types.js';
import { LIMITS } from '../shared/types.js';
import { CARD_COLUMNS, withBoard } from './access.js';
import { currentUser } from './auth.js';
import { transaction, type Db } from './db.js';
import { HttpError, notFound } from './errors.js';
import { isId } from './validate.js';
import * as check from './validate.js';

export function boardRoutes(db: Db): Router {
  const router = Router();

  router.get('/boards', async (_req, res) => {
    const { rows } = await db.query<Board>(
      `SELECT b.id, b.name, b.owner_id AS "ownerId" FROM boards b
       JOIN board_members m ON m.board_id = b.id
       WHERE m.user_id = $1 ORDER BY lower(b.name), b.id`,
      [currentUser(res).id],
    );
    res.json(rows);
  });

  router.post('/boards', async (req, res) => {
    const name = check.requiredText(check.asBody(req.body).name, 'name', LIMITS.name);
    const userId = currentUser(res).id;
    const board = await transaction(db, async (tx) => {
      const { rows } = await tx.query<Board>(
        'INSERT INTO boards (name, owner_id) VALUES ($1, $2) RETURNING id, name, owner_id AS "ownerId"',
        [name, userId],
      );
      await tx.query('INSERT INTO board_members (board_id, user_id) VALUES ($1, $2)', [rows[0]!.id, userId]);
      return rows[0]!;
    });
    res.status(201).json(board);
  });

  router.get('/boards/:id', async (req, res) => {
    const detail = await withBoard(db, currentUser(res).id, req.params.id, async (tx, board) => {
      const members = await tx.query<User>(
        `SELECT u.id, u.name, u.email FROM users u
         JOIN board_members m ON m.user_id = u.id
         WHERE m.board_id = $1 ORDER BY lower(u.name), u.id`,
        [board.id],
      );
      const lists = await tx.query<List>(
        'SELECT id, name, position FROM lists WHERE board_id = $1 ORDER BY position, id',
        [board.id],
      );
      const cards = await tx.query<Card>(
        `SELECT ${CARD_COLUMNS} FROM cards
         WHERE list_id IN (SELECT id FROM lists WHERE board_id = $1) ORDER BY position, id`,
        [board.id],
      );
      return {
        ...board,
        members: members.rows,
        lists: lists.rows.map((list) => ({
          ...list,
          cards: cards.rows.filter((card) => card.listId === list.id),
        })),
      } satisfies BoardDetail;
    });
    res.json(detail);
  });

  router.patch('/boards/:id', async (req, res) => {
    const updated = await withBoard(db, currentUser(res).id, req.params.id, async (tx, board) => {
      const name = check.requiredText(check.asBody(req.body).name, 'name', LIMITS.name);
      await tx.query('UPDATE boards SET name = $1 WHERE id = $2', [name, board.id]);
      return { ...board, name };
    });
    res.json(updated);
  });

  router.delete('/boards/:id', async (req, res) => {
    const userId = currentUser(res).id;
    await withBoard(db, userId, req.params.id, async (tx, board) => {
      if (board.ownerId !== userId) throw new HttpError(403, 'Only the owner can delete the board');
      await tx.query('DELETE FROM boards WHERE id = $1', [board.id]);
    });
    res.status(204).end();
  });

  router.post('/boards/:id/members', async (req, res) => {
    const member = await withBoard(db, currentUser(res).id, req.params.id, async (tx, board) => {
      const email = check.email(check.asBody(req.body).email);
      const { rows } = await tx.query<User>('SELECT id, name, email FROM users WHERE email = $1', [email]);
      if (!rows[0]) throw new HttpError(404, 'No one has signed up with that email');
      const added = await tx.query(
        'INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [board.id, rows[0].id],
      );
      if (!added.rowCount) throw new HttpError(409, 'Already a member of this board');
      return rows[0];
    });
    res.status(201).json(member);
  });

  router.delete('/boards/:id/members/:userId', async (req, res) => {
    const userId = currentUser(res).id;
    await withBoard(db, userId, req.params.id, async (tx, board) => {
      const target = Number(req.params.userId);
      if (!isId(target)) throw notFound('Member');
      if (target === board.ownerId) throw new HttpError(400, 'The owner cannot be removed');
      if (userId !== board.ownerId && userId !== target) {
        throw new HttpError(403, 'Only the owner can remove others');
      }
      const removed = await tx.query('DELETE FROM board_members WHERE board_id = $1 AND user_id = $2', [
        board.id,
        target,
      ]);
      if (!removed.rowCount) throw notFound('Member');
      await tx.query(
        `UPDATE cards SET assignee_id = NULL
         WHERE assignee_id = $2 AND list_id IN (SELECT id FROM lists WHERE board_id = $1)`,
        [board.id, target],
      );
    });
    res.status(204).end();
  });

  return router;
}
