import type { Card } from '../../shared/api.js';
import { HttpError } from '../errors.js';
import type { Tx } from './access.js';
import { isId } from './access.js';

export const cardColumns = [
  'cards.id',
  'cards.list_id as listId',
  'cards.title',
  'cards.description',
  'cards.due_date as dueDate',
  'cards.assignee_id as assigneeId',
  'cards.position',
] as const;

export async function addCard(tx: Tx, listId: string, title: string): Promise<Card> {
  const { count } = await tx
    .selectFrom('cards')
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .where('list_id', '=', listId)
    .executeTakeFirstOrThrow();
  return tx
    .insertInto('cards')
    .values({ list_id: listId, title, position: Number(count) })
    .returning(cardColumns)
    .executeTakeFirstOrThrow();
}

/** Puts a card at a position in a list of the same board, and closes and opens the gaps. */
export async function moveCard(tx: Tx, boardId: string, cardId: string, listId: string, position: number) {
  const card = await tx.selectFrom('cards').select(['list_id', 'position']).where('id', '=', cardId).executeTakeFirst();
  if (!card) throw new HttpError(404, 'card not found');
  const list =
    isId(listId) &&
    (await tx.selectFrom('lists').select('id').where('id', '=', listId).where('board_id', '=', boardId).executeTakeFirst());
  if (!list) throw new HttpError(404, 'list not found');

  await tx
    .updateTable('cards')
    .set((eb) => ({ position: eb('position', '-', 1) }))
    .where('list_id', '=', card.list_id)
    .where('position', '>', card.position)
    .execute();

  const { count } = await tx
    .selectFrom('cards')
    .select((eb) => eb.fn.countAll<string>().as('count'))
    .where('list_id', '=', listId)
    .where('id', '!=', cardId)
    .executeTakeFirstOrThrow();
  const target = Math.min(position, Number(count));

  await tx
    .updateTable('cards')
    .set((eb) => ({ position: eb('position', '+', 1) }))
    .where('list_id', '=', listId)
    .where('position', '>=', target)
    .where('id', '!=', cardId)
    .execute();

  return tx
    .updateTable('cards')
    .set({ list_id: listId, position: target })
    .where('id', '=', cardId)
    .returning(cardColumns)
    .executeTakeFirstOrThrow();
}
