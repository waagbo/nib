import {
  closestCorners,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragOverEvent,
  type DragStartEvent,
  type DragEndEvent,
} from '@dnd-kit/core';
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useState, type ReactNode } from 'react';
import { LIMITS, type BoardDetail, type Card, type ListWithCards, type User } from '../../shared/types';
import { api } from '../api';
import { formatDate, useToday } from '../dates';
import type { Outcome } from '../pages/useBoard';
import { AddForm } from './AddForm';
import { EditableName } from './EditableName';
import styles from './Lists.module.css';

// Card and list ids come from different tables, so they are told apart here.
const cardKey = (id: number) => `card-${id}`;
const listKey = (id: number) => `list-${id}`;

const listIndexOf = (lists: ListWithCards[], key: string) =>
  lists.findIndex((list) => listKey(list.id) === key || list.cards.some((card) => cardKey(card.id) === key));

// The card under the pointer wins over the list around it. Keys have no pointer.
const collisions: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  if (!under.length) return closestCorners(args);
  const cards = under.filter((hit) => String(hit.id).startsWith('card-'));
  return cards.length ? cards : under;
};

interface Props {
  board: BoardDetail;
  setBoard: (board: BoardDetail) => void;
  change: (send: () => Promise<unknown>) => Promise<Outcome>;
  onOpen: (card: Card) => void;
  addList: ReactNode;
}

export function Lists({ board, setBoard, change, onOpen, addList }: Props) {
  // The lists while a card is in the air.
  const [dragging, setDragging] = useState<{ card: Card; lists: ListWithCards[] }>();
  const lists = dragging?.lists ?? board.lists;
  const today = useToday();

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // A swipe scrolls; press and hold lifts the card.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // Enter is left for opening the card.
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] },
    }),
  );

  const onDragStart = ({ active }: DragStartEvent) => {
    const card = board.lists.flatMap((list) => list.cards).find((c) => cardKey(c.id) === active.id);
    if (card) setDragging({ card, lists: board.lists });
  };

  // Makes room in another list as the card passes over it.
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over || !dragging) return;
    const from = listIndexOf(dragging.lists, String(active.id));
    const to = listIndexOf(dragging.lists, String(over.id));
    if (from < 0 || to < 0 || from === to) return;
    const target = dragging.lists[to].cards;
    const overIndex = target.findIndex((card) => cardKey(card.id) === over.id);
    const rect = active.rect.current.translated;
    const below = rect && rect.top > over.rect.top + over.rect.height / 2;
    const index = overIndex < 0 ? target.length : overIndex + (below ? 1 : 0);
    setDragging({
      card: dragging.card,
      lists: dragging.lists.map((list, i) => {
        if (i === from) return { ...list, cards: list.cards.filter((c) => c.id !== dragging.card.id) };
        if (i === to) return { ...list, cards: list.cards.toSpliced(index, 0, dragging.card) };
        return list;
      }),
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    setDragging(undefined);
    if (!over || !dragging) return;
    const { card } = dragging;
    const to = listIndexOf(dragging.lists, String(active.id));
    if (to < 0) return;
    let cards = dragging.lists[to].cards;
    const index = cards.findIndex((c) => c.id === card.id);
    const overIndex = cards.findIndex((c) => cardKey(c.id) === over.id);
    if (overIndex >= 0) cards = arrayMove(cards, index, overIndex);
    const position = overIndex >= 0 ? overIndex : index;
    const listId = dragging.lists[to].id;

    const before = board.lists.find((list) => list.cards.some((c) => c.id === card.id));
    if (before?.id === listId && before.cards.findIndex((c) => c.id === card.id) === position) return;

    // Shown at once; the reload after the change has the last word.
    setBoard({ ...board, lists: dragging.lists.map((list, i) => (i === to ? { ...list, cards } : list)) });
    void change(() => api('POST', `/cards/${card.id}/move`, { listId, position }));
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisions}
      // Slow enough to stop at the list you want.
      autoScroll={{ acceleration: 2, threshold: { x: 0.15, y: 0.15 } }}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragging(undefined)}
    >
      <div className={styles.board} data-testid="board">
        {lists.map((list, index) => (
          <Column key={list.id} list={list}>
            <div className={styles.listHeader}>
              <h2>
                <EditableName
                  label="List name"
                  name={list.name}
                  onSave={(name) => void change(() => api('PATCH', `/lists/${list.id}`, { name }))}
                />
              </h2>
              <button
                type="button"
                className={styles.tool}
                aria-label={`Move left: ${list.name}`}
                title="Move left"
                disabled={index === 0}
                onClick={() => void change(() => api('PATCH', `/lists/${list.id}`, { position: index - 1 }))}
              >
                ←
              </button>
              <button
                type="button"
                className={styles.tool}
                aria-label={`Move right: ${list.name}`}
                title="Move right"
                disabled={index === lists.length - 1}
                onClick={() => void change(() => api('PATCH', `/lists/${list.id}`, { position: index + 1 }))}
              >
                →
              </button>
              <button
                type="button"
                className={styles.tool}
                aria-label={`Delete list: ${list.name}`}
                title="Delete list"
                onClick={() => {
                  if (confirm(`Delete the list "${list.name}" and its cards? This cannot be undone.`)) {
                    void change(() => api('DELETE', `/lists/${list.id}`));
                  }
                }}
              >
                ×
              </button>
            </div>
            <SortableContext items={list.cards.map((card) => cardKey(card.id))} strategy={verticalListSortingStrategy}>
              <ul className={styles.cards}>
                {list.cards.map((card) => (
                  <SortableCard key={card.id} card={card} members={board.members} today={today} onOpen={onOpen} />
                ))}
              </ul>
            </SortableContext>
            <AddForm
              label={`New card in ${list.name}`}
              button="Add card"
              maxLength={LIMITS.cardTitle}
              onAdd={async (title) => (await change(() => api('POST', `/lists/${list.id}/cards`, { title }))) === 'done'}
            />
          </Column>
        ))}
        <div className={styles.newList}>{addList}</div>
      </div>
      <DragOverlay>
        {dragging && (
          <div className={`${styles.card} ${styles.lifted}`}>
            <CardFace card={dragging.card} members={board.members} today={today} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function Column({ list, children }: { list: ListWithCards; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: listKey(list.id) });
  return (
    <section ref={setNodeRef} className={styles.list} aria-label={list.name}>
      {children}
    </section>
  );
}

function SortableCard(props: { card: Card; members: User[]; today: string; onOpen: (card: Card) => void }) {
  const { card, onOpen } = props;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: cardKey(card.id) });
  return (
    <li>
      <div
        ref={setNodeRef}
        className={`${styles.card} ${isDragging ? styles.placeholder : ''}`}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        {...attributes}
        {...listeners}
        onClick={() => onOpen(card)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !isDragging) {
            event.preventDefault();
            onOpen(card);
          } else listeners?.onKeyDown?.(event);
        }}
        // Press and hold lifts the card instead of opening the phone's menu.
        onContextMenu={(event) => {
          if (matchMedia('(pointer: coarse)').matches) event.preventDefault();
        }}
      >
        <CardFace {...props} />
      </div>
    </li>
  );
}

function CardFace({ card, members, today }: { card: Card; members: User[]; today: string }) {
  const assignee = members.find((member) => member.id === card.assigneeId);
  const overdue = card.dueDate !== null && card.dueDate < today;
  return (
    <>
      <span className={styles.title}>{card.title}</span>
      {(card.dueDate || assignee) && (
        <span className={styles.meta}>
          {card.dueDate && (
            <span className={overdue ? styles.overdue : styles.due}>
              {overdue ? 'Overdue: ' : 'Due '}
              {formatDate(card.dueDate)}
            </span>
          )}
          {assignee && <span className={styles.assignee}>{assignee.name}</span>}
        </span>
      )}
    </>
  );
}
