import type { Board, User } from '../../shared/api.js';
import { HttpError } from '../errors.js';
import { isId, requireOwner, type Tx } from './access.js';

/** Adds the user with this email to the board. */
export async function invite(tx: Tx, boardId: string, email: string): Promise<User> {
  // Both sides folded by the database, as for login.
  const user = await tx
    .selectFrom('users')
    .select(['id', 'name', 'email'])
    .where((eb) => eb(eb.fn('lower', ['email']), '=', eb.fn<string>('lower', [eb.val(email.trim())])))
    .executeTakeFirst();
  if (!user) throw new HttpError(404, 'no user with that email');
  const added = await tx
    .insertInto('board_members')
    .values({ board_id: boardId, user_id: user.id })
    .onConflict((conflict) => conflict.doNothing())
    .returning('user_id')
    .executeTakeFirst();
  if (!added) throw new HttpError(409, 'already a member of this board');
  return user;
}

/**
 * Takes a user off the board, and unassigns their cards there. The owner removes others, and any
 * other member only themselves, which is leaving.
 */
export async function removeMember(tx: Tx, board: Board, actorId: string, memberId: string): Promise<void> {
  // Ids from the database are lower case, and the one in the address may not be.
  const id = memberId.toLowerCase();
  if (id !== actorId) requireOwner(actorId, board);
  if (id === board.ownerId) throw new HttpError(409, "the owner can't be removed");
  const removed =
    isId(id) &&
    (await tx.deleteFrom('board_members').where('board_id', '=', board.id).where('user_id', '=', id).returning('user_id').executeTakeFirst());
  if (!removed) throw new HttpError(404, 'member not found');
  await tx
    .updateTable('cards')
    .set({ assignee_id: null })
    .where('assignee_id', '=', id)
    .where('list_id', 'in', (eb) => eb.selectFrom('lists').select('id').where('board_id', '=', board.id))
    .execute();
}
