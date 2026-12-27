import {
  closestCenter,
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useState } from 'react';
import type { BoardContents, Card, User } from '../../shared/api.js';
import { applyMove, type BoardStore } from '../boardStore.js';
import { cardDrafts, isChanged } from '../cardDrafts.js';
import { showDate, useToday } from '../dates.js';
import { useAddForm, withAdded } from '../resource.js';
import { FormError } from '../states.js';
import { useStore } from '../store.js';

type ListsData = BoardContents['lists'];

/**
 * What the pointer is over. Over a list but between or below its cards, that is the nearest card.
 * The keyboard has no pointer, so there it is what is nearest.
 */
const collisions: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  if (!under.length) return closestCorners(args);
  const isList = (id: UniqueIdentifier) => args.droppableContainers.find((c) => c.id === id)?.data.current?.isList;
  const card = under.find((hit) => !isList(hit.id));
  if (card) return [card];
  const cardIds: UniqueIdentifier[] =
    args.droppableContainers.find((c) => c.id === under[0]!.id)?.data.current?.cardIds ?? [];
  const inList = args.droppableContainers.filter((c) => cardIds.includes(c.id));
  return inList.length ? closestCenter({ ...args, droppableContainers: inList }) : under;
};

/** Space picks a card up. Enter opens it, and also drops one that is being moved. */
const KEYS = { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] };

export function Lists({ board, lists, members }: { board: BoardStore; lists: ListsData; members: User[] }) {
  /** While dragging: the lists as they would be if the card were dropped now. */
  const [drag, setDrag] = useState<{ cardId: string; lists: ListsData }>();
  const sensors = useSensors(
    // A few pixels of travel first, so that a click stays a click.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: KEYS }),
  );
  const shown = drag?.lists ?? lists;
  const cards = shown.flatMap((list) => list.cards);
  /** The list with this id, or holding the card with it. */
  const listAt = (from: ListsData, id: UniqueIdentifier) =>
    from.find((list) => list.id === id || list.cards.some((card) => card.id === id));
  const title = (id: UniqueIdentifier) => cards.find((card) => card.id === id)?.title ?? 'card';
  const where = (id: UniqueIdentifier) => listAt(shown, id)?.name ?? 'no list';

  function dragOver({ active, over }: DragOverEvent) {
    if (!drag || !over) return;
    const from = listAt(drag.lists, active.id);
    const to = listAt(drag.lists, over.id);
    if (!from || !to || from.id === to.id) return;
    const overIndex = to.cards.findIndex((card) => card.id === over.id);
    const rect = active.rect.current.translated;
    const below = rect && rect.top > over.rect.top + over.rect.height / 2;
    const position = overIndex < 0 ? to.cards.length : overIndex + (below ? 1 : 0);
    const moved = applyMove({ lists: drag.lists }, { cardId: drag.cardId, listId: to.id, position });
    setDrag({ cardId: drag.cardId, lists: moved.lists });
  }

  function dragEnd({ active, over }: DragEndEvent) {
    setDrag(undefined);
    if (!drag || !over) return;
    const to = listAt(drag.lists, active.id);
    if (!to) return;
    const ids = to.cards.map((card) => card.id);
    const at = ids.indexOf(drag.cardId);
    const overAt = ids.indexOf(String(over.id));
    const position = arrayMove(ids, at, overAt < 0 ? at : overAt).indexOf(drag.cardId);
    const before = listAt(lists, drag.cardId);
    if (before?.id === to.id && before.cards.findIndex((card) => card.id === drag.cardId) === position) return;
    board.move({ cardId: drag.cardId, listId: to.id, position });
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisions}
      onDragStart={({ active }) => setDrag({ cardId: String(active.id), lists })}
      onDragOver={dragOver}
      onDragEnd={dragEnd}
      onDragCancel={() => setDrag(undefined)}
      accessibility={{
        screenReaderInstructions: {
          draggable:
            'Press Enter to open the card. To move it, press Space, use the arrow keys, and press Space again. Escape cancels.',
        },
        announcements: {
          onDragStart: ({ active }) => `Picked up ${title(active.id)}.`,
          onDragOver: ({ active, over }) => (over ? `${title(active.id)} is over ${where(over.id)}.` : undefined),
          onDragEnd: ({ active, over }) => (over ? `Dropped ${title(active.id)} in ${where(over.id)}.` : undefined),
          onDragCancel: ({ active }) => `Stopped moving ${title(active.id)}.`,
        },
      }}
    >
      <div className="lists">
        {shown.map((list) => (
          <BoardList key={list.id} board={board} list={list} members={members} />
        ))}
      </div>
      <DragOverlay>{drag && <div className="card">{title(drag.cardId)}</div>}</DragOverlay>
    </DndContext>
  );
}

function BoardList({ board, list, members }: { board: BoardStore; list: ListsData[number]; members: User[] }) {
  const { setNodeRef } = useDroppable({
    id: list.id,
    data: { isList: true, cardIds: list.cards.map((card) => card.id) },
  });
  return (
    <section className="list" ref={setNodeRef} aria-label={list.name}>
      <h2>{list.name}</h2>
      <SortableContext items={list.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
        <ul className="cards">
          {list.cards.map((card) => (
            <ListCard
              key={card.id}
              card={card}
              assignee={members.find((member) => member.id === card.assigneeId)?.name}
              open={() => board.openCard.set({ cardId: card.id, openedOnListId: list.id })}
            />
          ))}
        </ul>
      </SortableContext>
      {list.cards.length === 0 && <p>No cards yet.</p>}
      <NewCard board={board} listId={list.id} />
    </section>
  );
}

function ListCard({ card, assignee, open }: { card: Card; assignee?: string; open: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: card.id });
  const today = useToday();
  const draft = useStore(cardDrafts.get(card.id));
  const overdue = card.dueDate !== null && card.dueDate < today;
  return (
    <li
      ref={setNodeRef}
      className={['card', isDragging && 'dragging', overdue && 'overdue'].filter(Boolean).join(' ')}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || isDragging) return listeners?.onKeyDown?.(event);
        // Or else the same key press reaches what gets the focus in the window.
        event.preventDefault();
        open();
      }}
    >
      {card.title}
      {card.dueDate && (
        <div className="due">
          {overdue ? 'Overdue: ' : 'Due '}
          {showDate(card.dueDate)}
        </div>
      )}
      {assignee && <div>{assignee}</div>}
      {!draft.saving && isChanged(draft) && <div className="unsaved">Changes not saved</div>}
    </li>
  );
}

function NewCard({ board, listId }: { board: BoardStore; listId: string }) {
  const form = useAddForm<BoardContents, Card>(
    `new-card:${listId}`,
    board.contents,
    `/api/lists/${listId}/cards`,
    // A card saved by an earlier try may have been moved since, so it goes where it says it is.
    (contents, card) => ({
      ...contents,
      lists: contents.lists.map((list) =>
        list.id === card.listId ? { ...list, cards: withAdded(list.cards, card) } : list,
      ),
    }),
  );
  return (
    <form onSubmit={form.submit}>
      <label>
        Card title <input {...form.input('title')} />
      </label>{' '}
      <button disabled={form.saving}>{form.saving ? 'Adding…' : 'Add card'}</button>
      <FormError message={form.error} />
    </form>
  );
}
