import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useState } from 'react';
import { LIMITS, type BoardDetail, type Card, type ListWithCards, type User } from '../shared/types';
import { api } from './api';
import { findCard, formatDate, isOverdue, moveCard } from './logic';
import type { Change } from './useBoard';
import { AddForm, Avatar, EditableName } from './ui';

interface Props {
  board: BoardDetail;
  change: Change;
  onOpen: (cardId: number) => void;
}

// Cards and lists are both places to drop on, so their drag ids say which they are.
const cardKey = (id: number) => `card-${id}`;
const listKey = (id: number) => `list-${id}`;
const idOf = (key: UniqueIdentifier) => Number(String(key).split('-')[1]);

/** Where a card dragged over `overKey` belongs. */
function destination(lists: ListWithCards[], { active, over }: DragOverEvent | DragEndEvent) {
  if (!over) return undefined;
  if (String(over.id).startsWith('list-')) {
    const list = lists.find((candidate) => candidate.id === idOf(over.id));
    if (!list) return undefined;
    const current = findCard(lists, idOf(active.id));
    // Over its own list but no particular card: it stays where it is.
    return { listId: list.id, position: current?.list.id === list.id ? current.index : list.cards.length };
  }
  const found = findCard(lists, idOf(over.id));
  if (!found) return undefined;
  const moved = active.rect.current.translated;
  // Coming from another list, a card held below the middle of this one goes after it.
  const after =
    findCard(lists, idOf(active.id))?.list.id !== found.list.id &&
    moved !== null &&
    moved.top > over.rect.top + over.rect.height / 2;
  return { listId: found.list.id, position: found.index + (after ? 1 : 0) };
}

export function Lists({ board, change, onOpen }: Props) {
  // While a card is being dragged, `draft` shows where it would land.
  const [draft, setDraft] = useState<ListWithCards[] | null>(null);
  const [draggedId, setDraggedId] = useState<number | null>(null);
  const lists = draft ?? board.lists;
  const dragged = draggedId === null ? undefined : findCard(lists, draggedId)?.card;

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Press and hold to drag, so that a swipe still scrolls the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    // Space picks a card up and puts it down. Enter is left for opening it.
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ['Space'], end: ['Space', 'Enter'], cancel: ['Escape'] },
    }),
  );

  function stop() {
    setDraft(null);
    setDraggedId(null);
  }

  function dragOver(event: DragOverEvent) {
    const to = destination(lists, event);
    const from = findCard(lists, idOf(event.active.id));
    // Moves within one list are drawn by the sortable list itself.
    if (to && from && to.listId !== from.list.id) {
      setDraft(moveCard(lists, from.card.id, to.listId, to.position));
    }
  }

  function dragEnd(event: DragEndEvent) {
    const cardId = idOf(event.active.id);
    const to = destination(lists, event);
    const before = findCard(board.lists, cardId);
    stop();
    if (!to || !before || (to.listId === before.list.id && to.position === before.index)) return;
    void change(
      () => api('POST', `/cards/${cardId}/move`, to),
      (current) => ({ ...current, lists: moveCard(current.lists, cardId, to.listId, to.position) }),
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={({ active }) => {
        setDraggedId(idOf(active.id));
        setDraft(board.lists);
      }}
      onDragOver={dragOver}
      onDragEnd={dragEnd}
      onDragCancel={stop}
    >
      <div className="lists">
        {lists.map((list, index) => (
          <Column
            key={list.id}
            list={list}
            index={index}
            count={lists.length}
            members={board.members}
            change={change}
            onOpen={onOpen}
          />
        ))}
        <section className="list add-list">
          <AddForm
            label="New list name"
            button="Add list"
            maxLength={LIMITS.name}
            onAdd={(name) => change(() => api('POST', `/boards/${board.id}/lists`, { name }))}
          />
        </section>
      </div>
      <DragOverlay>{dragged && <CardFace card={dragged} members={board.members} />}</DragOverlay>
    </DndContext>
  );
}

function Column(props: {
  list: ListWithCards;
  index: number;
  count: number;
  members: User[];
  change: Change;
  onOpen: (cardId: number) => void;
}) {
  const { list, change } = props;
  const { setNodeRef } = useDroppable({ id: listKey(list.id) });
  const [adding, setAdding] = useState(false);
  const [menu, setMenu] = useState(false);

  function act(action: () => void) {
    setMenu(false);
    action();
  }
  const moveTo = (position: number) => change(() => api('PATCH', `/lists/${list.id}`, { position }));

  return (
    <section className="list" aria-label={list.name} ref={setNodeRef}>
      <div className="list-head">
        <h2>
          <EditableName
            name={list.name}
            label="list"
            onSave={(name) =>
              void change(
                () => api('PATCH', `/lists/${list.id}`, { name }),
                (board) => ({ ...board, lists: board.lists.map((l) => (l.id === list.id ? { ...l, name } : l)) }),
              )
            }
          />
        </h2>
        <button type="button" aria-label={`Actions for ${list.name}`} aria-expanded={menu} onClick={() => setMenu(!menu)}>
          ⋯
        </button>
      </div>
      {menu && (
        <div className="menu">
          <button type="button" disabled={props.index === 0} onClick={() => act(() => moveTo(props.index - 1))}>
            ← Move left
          </button>
          <button
            type="button"
            disabled={props.index === props.count - 1}
            onClick={() => act(() => moveTo(props.index + 1))}
          >
            Move right →
          </button>
          <button
            type="button"
            className="danger"
            onClick={() =>
              act(() => {
                if (window.confirm(`Delete the list "${list.name}" and its cards?`)) {
                  void change(() => api('DELETE', `/lists/${list.id}`));
                }
              })
            }
          >
            Delete list
          </button>
        </div>
      )}
      <SortableContext items={list.cards.map((card) => cardKey(card.id))} strategy={verticalListSortingStrategy}>
        <ul className="cards">
          {list.cards.map((card) => (
            <SortableCard key={card.id} card={card} members={props.members} onOpen={props.onOpen} />
          ))}
        </ul>
      </SortableContext>
      {adding ? (
        <AddForm
          label="Card title"
          button="Add"
          maxLength={LIMITS.title}
          autoFocus
          onAdd={(title) => change(() => api('POST', `/lists/${list.id}/cards`, { title }))}
          onCancel={() => setAdding(false)}
        />
      ) : (
        <button type="button" className="add-card" onClick={() => setAdding(true)}>
          + Add a card
        </button>
      )}
    </section>
  );
}

function SortableCard({ card, members, onOpen }: { card: Card; members: User[]; onOpen: (id: number) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: cardKey(card.id),
  });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <button
        type="button"
        className={isDragging ? 'card-button placeholder' : 'card-button'}
        {...attributes}
        {...listeners}
        onClick={() => onOpen(card.id)}
        onContextMenu={(event) => event.preventDefault()}
      >
        <CardFace card={card} members={members} />
      </button>
    </li>
  );
}

function CardFace({ card, members }: { card: Card; members: User[] }) {
  const assignee = members.find((member) => member.id === card.assigneeId);
  const overdue = card.dueDate !== null && isOverdue(card.dueDate);
  return (
    <span className="card">
      <span className="card-title">{card.title}</span>
      {(card.dueDate || assignee) && (
        <span className="card-meta">
          {card.dueDate && (
            <span className={overdue ? 'due overdue' : 'due'}>
              {overdue ? 'Overdue: ' : 'Due '}
              {formatDate(card.dueDate)}
            </span>
          )}
          {assignee && (
            <span className="assignee">
              <Avatar user={assignee} /> {assignee.name}
            </span>
          )}
        </span>
      )}
    </span>
  );
}
