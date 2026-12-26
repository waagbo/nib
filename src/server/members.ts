import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import type { InviteBody, User } from '../shared/api.js';
import { changeAsMember, parseId, requireOwner, type Access } from './access.js';
import { HttpError } from './errors.js';
import { cleanText, stringBody } from './input.js';

export function memberRoutes(app: FastifyInstance, pool: pg.Pool) {
  app.post<{ Params: { id: string }; Body: InviteBody }>(
    '/api/boards/:id/members',
    { schema: { body: stringBody('email') } },
    async (request, reply) => {
      const user = await changeAsMember(pool, 'board', request.params.id, request.user.id, async (db, access) => {
        requireOwner(access);
        return invite(db, access.boardId, cleanText(request.body.email, 'email', 254));
      });
      return reply.code(201).send(user);
    },
  );

  app.delete<{ Params: { id: string; userId: string } }>('/api/boards/:id/members/:userId', async (request, reply) => {
    const userId = parseId(request.params.userId);
    await changeAsMember(pool, 'board', request.params.id, request.user.id, async (db, access) => {
      // A member can remove only themselves, which is how they leave.
      if (userId !== request.user.id) requireOwner(access);
      else if (access.isOwner) throw new HttpError(403, 'the owner cannot leave the board');
      await removeMember(db, access, userId);
    });
    return reply.code(204).send();
  });
}

/**
 * Ends a membership, and removes the user as assigned member from the cards of
 * the board. The caller must hold the board lock, so that no assignment can come
 * between the two.
 */
async function removeMember(db: pg.PoolClient, { boardId }: Access, userId: number | null) {
  const { rowCount } = await db.query('DELETE FROM board_members WHERE board_id = $1 AND user_id = $2', [
    boardId,
    userId,
  ]);
  if (rowCount === 0) throw new HttpError(404, 'member not found');
  await db.query(
    `UPDATE cards SET assignee_id = NULL FROM lists
     WHERE lists.id = cards.list_id AND lists.board_id = $1 AND cards.assignee_id = $2`,
    [boardId, userId],
  );
}

/** Makes the user with this email address a member. The caller must hold the board lock. */
async function invite(db: pg.PoolClient, boardId: number, email: string) {
  const { rows } = await db.query<User>('SELECT id, name, email FROM users WHERE lower(email) = lower($1)', [email]);
  const user = rows[0];
  if (!user) throw new HttpError(404, 'no user with that email');
  const { rowCount } = await db.query(
    'INSERT INTO board_members (board_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [boardId, user.id],
  );
  if (rowCount === 0) throw new HttpError(409, 'that user is already a member');
  return user;
}
