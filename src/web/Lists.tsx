import {
  closestCenter,
  closestCorners,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { type ReactNode, useState } from 'react';
import { formatDay, useToday } from './dates.ts';
import styles from './Lists.module.css';
import { moveCard } from './moveCard.ts';
import { NameBar } from './NameBar.tsx';
import { nameAmong } from './names.ts';
import type { Card, List, User } from './types.ts';
import { AddForm } from './ui.tsx';

interface Props {
  lists: List[];
  /** For the names of who has each card. */
  members: User[];
  onDragging: (active: boolean) => void;
  onMove: (cardId: number, listId: number, position: number) => void;
  onMoveList: (listId: number, position: number) => void;
  onCancel: () => void;
  openCard: (cardId: number) => void;
  addCard: (listId: number, title: string) => Promise<void>;
  renameList: (listId: number, name: string) => Promise<void>;
  deleteList: (listId: number) => Promise<void>;
  children: ReactNode;
}

// While a card is held near an edge. About 500 pixels a second at the very edge, slower
// further in; dnd-kit's own 2000 runs past every list on a phone before one can stop.
const AUTO_SCROLL = { acceleration: 7, interval: 16 };

const cardKey = (id: number) => `card-${id}`;
const isCardKey = (key: string | number) => String(key).startsWith('card-');
const cardId = (key: string | number) => Number(String(key).slice('card-'.length));
const listKey = (id: number) => `list-${id}`;
const isListKey = (key: string | number) => String(key).startsWith('list-');

type Rects = Parameters<CollisionDetection>[0]['droppableRects'];

/** The lists and where they are, nearest first. All are equally wide, so the left edge tells. */
function listsByDistance(rects: Rects, left: number) {
  const distance = (rect: { left: number }) => Math.abs(rect.left - left);
  return [...rects].filter(([id]) => isListKey(id)).sort(([, a], [, b]) => distance(a) - distance(b));
}

const closestList: CollisionDetection = ({ collisionRect, droppableRects }) =>
  listsByDistance(droppableRects, collisionRect.left).map(([id]) => ({ id }));

/** An arrow takes a list one place along; cards move as dnd-kit has them. */
const keyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const { active, collisionRect, droppableRects } = args.context;
  if (!active || !isListKey(active.id)) return sortableKeyboardCoordinates(event, args);
  if (!event.code.startsWith('Arrow')) return;
  event.preventDefault();
  const step = event.code === 'ArrowRight' ? 1 : event.code === 'ArrowLeft' ? -1 : 0;
  if (!step || !collisionRect) return;
  const places = listsByDistance(droppableRects, collisionRect.left).map(([, rect]) => rect.left);
  const here = places[0];
  places.sort((a, b) => a - b);
  const next = places[places.indexOf(here!) + step];
  return next === undefined ? undefined : { x: next, y: collisionRect.top };
};

/** The list and place that a card or a list under the drag stands for. */
function locate(lists: List[], key: string | number) {
  for (const list of lists) {
    if (key === listKey(list.id)) return { list, index: list.cards.length, onList: true };
    const index = list.cards.findIndex((card) => cardKey(card.id) === key);
    if (index >= 0) return { list, index, onList: false };
  }
}

export function Lists({ lists, members, onDragging, onMove, onMoveList, onCancel, children, ...actions }: Props) {
  const today = useToday();
  const names = new Map(members.map((member) => [member.id, nameAmong(member, members)]));
  const assignee = (card: Card) => (card.assigneeId === null ? undefined : names.get(card.assigneeId));
  // The order while a card or a list is in the air.
  const [draft, setDraft] = useState<List[]>();
  const [activeKey, setActiveKey] = useState<string>();
  const shown = draft ?? lists;
  const activeId = activeKey !== undefined && isCardKey(activeKey) ? cardId(activeKey) : undefined;
  const active = shown.flatMap((list) => list.cards).find((card) => card.id === activeId);
  const activeList = shown.find((list) => listKey(list.id) === activeKey);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Press and hold, so that a swipe still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: keyboardCoordinates }),
  );

  /** The card under the pointer, or else the list: its nearest card, or its end. */
  const collisions: CollisionDetection = (args) => {
    if (isListKey(args.active.id)) return closestList(args);
    const pointer = args.pointerCoordinates;
    if (!pointer) return closestCorners(args);
    const under = pointerWithin(args);
    const card = under.find((hit) => isCardKey(hit.id));
    if (card) return [card];
    const list = shown.find((l) => under.some((hit) => hit.id === listKey(l.id)));
    if (!list) {
      // The empty space below a short list is that list's end.
      const above = shown.find((l) => {
        const rect = args.droppableRects.get(listKey(l.id));
        return rect && pointer.x >= rect.left && pointer.x <= rect.right && pointer.y > rect.bottom;
      });
      return above ? [{ id: listKey(above.id) }] : [];
    }
    const last = list.cards.at(-1);
    const lastRect = last && args.droppableRects.get(cardKey(last.id));
    if (!lastRect || pointer.y > lastRect.bottom) return under;
    const keys = new Set<string | number>(list.cards.map((c) => cardKey(c.id)));
    return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => keys.has(c.id)) });
  };

  function finish() {
    setDraft(undefined);
    setActiveKey(undefined);
    onDragging(false);
  }

  function cancel() {
    finish();
    onCancel();
  }

  // Moves the card into the list it is over, so that the others make room there.
  function dragOver({ active, over }: DragOverEvent) {
    if (!over || activeId === undefined) return;
    const from = locate(shown, active.id);
    const to = locate(shown, over.id);
    if (!from || !to || from.list.id === to.list.id) return;
    const top = active.rect.current.translated?.top ?? 0;
    const below = !to.onList && top > over.rect.top + over.rect.height / 2;
    setDraft(moveCard(shown, activeId, to.list.id, to.index + (below ? 1 : 0)));
  }

  function dragStart({ active }: DragStartEvent) {
    onDragging(true);
    setDraft(lists);
    setActiveKey(String(active.id));
  }

  function dragEnd({ active, over }: DragEndEvent) {
    if (isListKey(active.id)) {
      const from = lists.findIndex((list) => listKey(list.id) === active.id);
      const to = lists.findIndex((list) => listKey(list.id) === over?.id);
      if (from < 0 || to < 0 || from === to) return cancel();
      finish();
      return onMoveList(lists[from]!.id, to);
    }
    const from = locate(shown, active.id);
    const to = over && locate(shown, over.id);
    const start = locate(lists, active.id);
    if (!from || !to || !start || activeId === undefined) return cancel();
    // By now the card is in the list it was dropped on; only its place may still change.
    let index = from.index;
    if (to.list.id === from.list.id && over.id !== active.id) {
      index = to.onList ? from.list.cards.length - 1 : to.index;
    }
    if (from.list.id === start.list.id && index === start.index) return cancel();
    finish();
    onMove(activeId, from.list.id, index);
  }

  return (
    <DndContext
      sensors={sensors}
      autoScroll={AUTO_SCROLL}
      collisionDetection={collisions}
      onDragStart={dragStart}
      onDragOver={dragOver}
      onDragEnd={dragEnd}
      onDragCancel={cancel}
    >
      <div className={styles.lists}>
        <SortableContext items={shown.map((list) => listKey(list.id))} strategy={horizontalListSortingStrategy}>
          {shown.map((list) => (
            <ListSection
              key={list.id}
              list={list}
              today={today}
              assignee={assignee}
              draggingList={activeList !== undefined}
              {...actions}
            />
          ))}
        </SortableContext>
        {children}
      </div>
      <DragOverlay>
        {active && (
          <div className={`${styles.card} ${styles.lifted}`}>
            <CardFace card={active} today={today} assignee={assignee(active)} />
          </div>
        )}
        {activeList && (
          <div className={`${styles.list} ${styles.lifted}`}>
            <p className={styles.title}>{activeList.name}</p>
            {activeList.cards.map((card) => (
              <div key={card.id} className={styles.card}>
                <CardFace card={card} today={today} assignee={assignee(card)} />
              </div>
            ))}
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

type ListProps = Pick<Props, 'openCard' | 'addCard' | 'renameList' | 'deleteList'> & {
  list: List;
  today: string;
  assignee: (card: Card) => string | undefined;
  draggingList: boolean;
};

function ListSection({ list, today, assignee, draggingList, openCard, addCard, renameList, deleteList }: ListProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: listKey(list.id) });
  const count = list.cards.length;
  const cards = count === 0 ? '' : count === 1 ? ' and its card' : ` and its ${count} cards`;
  return (
    <section
      ref={setNodeRef}
      className={`${styles.list} ${isDragging ? styles.placeholder : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      aria-label={list.name}
    >
      <NameBar
        what="list"
        name={list.name}
        question={`Delete the list “${list.name}”${cards}? This cannot be undone.`}
        rename={(name) => renameList(list.id, name)}
        remove={() => deleteList(list.id)}
      >
        <h2>
          {/* The name is what a list is dragged by. */}
          <span
            ref={setActivatorNodeRef}
            className={styles.handle}
            {...attributes}
            {...listeners}
            onContextMenu={(event) => event.preventDefault()}
          >
            {list.name}
          </span>
        </h2>
      </NameBar>
      <SortableContext items={list.cards.map((card) => cardKey(card.id))} strategy={verticalListSortingStrategy}>
        <ul>
          {list.cards.map((card) => (
            <CardItem
              key={card.id}
              card={card}
              today={today}
              assignee={assignee(card)}
              draggingList={draggingList}
              open={openCard}
            />
          ))}
        </ul>
      </SortableContext>
      {list.cards.length === 0 && <p className={styles.empty}>No cards yet</p>}
      <AddForm label="New card title" button="Add card" add={(title) => addCard(list.id, title)} />
    </section>
  );
}

/** What a card shows on the board. It is overdue from the day after its due date. */
function CardFace({ card, today, assignee }: { card: Card; today: string; assignee: string | undefined }) {
  const overdue = card.dueDate !== null && card.dueDate < today;
  return (
    <>
      {card.title}
      {card.dueDate && (
        <span className={`${styles.due} ${overdue ? styles.overdue : ''}`}>
          {overdue ? 'Overdue: ' : 'Due '}
          <time dateTime={card.dueDate}>{formatDay(card.dueDate)}</time>
        </span>
      )}
      {assignee !== undefined && <span className={styles.assignee}>Assigned to {assignee}</span>}
    </>
  );
}

interface CardItemProps {
  card: Card;
  today: string;
  assignee: string | undefined;
  draggingList: boolean;
  open: (cardId: number) => void;
}

function CardItem({ card, today, assignee, draggingList, open }: CardItemProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    // A list in the air can only be put where a list is.
    useSortable({ id: cardKey(card.id), disabled: { droppable: draggingList } });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <div
        ref={setActivatorNodeRef}
        data-card={card.id}
        className={`${styles.card} ${isDragging ? styles.placeholder : ''}`}
        {...attributes}
        {...listeners}
        // dnd-kit keeps back the click that ends a drag.
        onClick={() => open(card.id)}
        // Enter opens, and is left to the drag only while there is one, to put the card down.
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || isDragging) return listeners?.onKeyDown?.(event);
          event.preventDefault();
          open(card.id);
        }}
        // A long press would otherwise open the phone's menu.
        onContextMenu={(event) => event.preventDefault()}
      >
        <CardFace card={card} today={today} assignee={assignee} />
      </div>
    </li>
  );
}
