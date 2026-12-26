import { notAMember, type Card, type CreateCardBody, type UpdateCardBody } from '../../shared/api.js';
import { HttpError } from '../errors.js';
import type { Tx } from './access.js';
import { isId } from './access.js';
import { nextPosition } from './positions.js';

export const cardColumns = [
  'cards.id',
  'cards.list_id as listId',
  'cards.title',
  'cards.description',
  'cards.due_date as dueDate',
  'cards.assignee_id as assigneeId',
  'cards.position',
] as const;

/**
 * 400 unless the id is null, unsent or a member's. The board must be locked, as `changeBoard` does,
 * so that the member can't be removed before the card is saved.
 */
async function requireMember(tx: Tx, boardId: string, userId: string | null | undefined) {
  if (userId === null || userId === undefined) return;
  const member =
    isId(userId) &&
    (await tx.selectFrom('board_members').select('user_id').where('board_id', '=', boardId).where('user_id', '=', userId).executeTakeFirst());
  if (!member) throw new HttpError(400, notAMember);
}

/** The columns for the fields that were sent; those left out stay as they are. */
const columnsOf = ({ title, description, dueDate, assigneeId }: UpdateCardBody) => ({
  ...(title !== undefined && { title: title.trim() }),
  ...(description !== undefined && { description }),
  ...(dueDate !== undefined && { due_date: dueDate }),
  ...(assigneeId !== undefined && { assignee_id: assigneeId }),
});

export async function addCard(tx: Tx, boardId: string, listId: string, fields: CreateCardBody): Promise<Card> {
  const { title, ...rest } = fields;
  await requireMember(tx, boardId, rest.assigneeId);
  const position = await nextPosition(tx, { kind: 'list', id: listId });
  return tx
    .insertInto('cards')
    .values({ due_date: null, assignee_id: null, ...columnsOf(rest), title: title.trim(), list_id: listId, position })
    .returning(cardColumns)
    .executeTakeFirstOrThrow();
}

export async function editCard(tx: Tx, boardId: string, cardId: string, changes: UpdateCardBody): Promise<Card> {
  await requireMember(tx, boardId, changes.assigneeId);
  return tx.updateTable('cards').set(columnsOf(changes)).where('id', '=', cardId).returning(cardColumns).executeTakeFirstOrThrow();
}

/** Removes a card, and closes the gap it leaves. */
export async function deleteCard(tx: Tx, cardId: string): Promise<void> {
  const card = await tx.deleteFrom('cards').where('id', '=', cardId).returning(['list_id', 'position']).executeTakeFirstOrThrow();
  await tx
    .updateTable('cards')
    .set((eb) => ({ position: eb('position', '-', 1) }))
    .where('list_id', '=', card.list_id)
    .where('position', '>', card.position)
    .execute();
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

  // The card itself still counts in its own list, though it is not one of the others there.
  const others = (await nextPosition(tx, { kind: 'list', id: listId })) - (card.list_id === listId ? 1 : 0);
  const target = Math.min(position, others);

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
