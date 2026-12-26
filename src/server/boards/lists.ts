import type { List, UpdateListBody } from '../../shared/api.js';
import type { Tx } from './access.js';
import { closeGap, nextPosition, openGap } from './positions.js';

export const listColumns = ['id', 'name', 'position'] as const;

/** Renames a list, moves it, or both. A position past the end means last. */
export async function editList(tx: Tx, boardId: string, listId: string, { name, position }: UpdateListBody): Promise<List> {
  const list = await tx.selectFrom('lists').select(listColumns).where('id', '=', listId).executeTakeFirstOrThrow();
  let target = list.position;
  if (position !== undefined) {
    const board = { kind: 'board', id: boardId } as const;
    target = Math.min(position, (await nextPosition(tx, board)) - 1);
    await closeGap(tx, board, list.position);
    await openGap(tx, board, target, listId);
  }
  return tx
    .updateTable('lists')
    .set({ position: target, ...(name !== undefined && { name: name.trim() }) })
    .where('id', '=', listId)
    .returning(listColumns)
    .executeTakeFirstOrThrow();
}

/** Removes a list and, by the database's cascade, its cards. Closes the gap it leaves. */
export async function deleteList(tx: Tx, boardId: string, listId: string): Promise<void> {
  const list = await tx.deleteFrom('lists').where('id', '=', listId).returning('position').executeTakeFirstOrThrow();
  await closeGap(tx, { kind: 'board', id: boardId }, list.position);
}
