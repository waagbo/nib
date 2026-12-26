import {
  closestCenter,
  closestCorners,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { type ReactNode, useState } from 'react';
import styles from './Lists.module.css';
import { moveCard } from './moveCard.ts';
import type { Card, List } from './types.ts';
import { AddForm } from './ui.tsx';

interface Props {
  lists: List[];
  onDragging: (active: boolean) => void;
  onMove: (cardId: number, listId: number, position: number) => void;
  onCancel: () => void;
  addCard: (listId: number, title: string) => Promise<void>;
  children: ReactNode;
}

// While a card is held near an edge. About 500 pixels a second at the very edge, slower
// further in; dnd-kit's own 2000 runs past every list on a phone before one can stop.
const AUTO_SCROLL = { acceleration: 7, interval: 16 };

const cardKey = (id: number) => `card-${id}`;
const isCardKey = (key: string | number) => String(key).startsWith('card-');
const cardId = (key: string | number) => Number(String(key).slice('card-'.length));
const listKey = (id: number) => `list-${id}`;

/** The list and place that a card or a list under the drag stands for. */
function locate(lists: List[], key: string | number) {
  for (const list of lists) {
    if (key === listKey(list.id)) return { list, index: list.cards.length, onList: true };
    const index = list.cards.findIndex((card) => cardKey(card.id) === key);
    if (index >= 0) return { list, index, onList: false };
  }
}

export function Lists({ lists, onDragging, onMove, onCancel, addCard, children }: Props) {
  // The order while a card is in the air.
  const [draft, setDraft] = useState<List[]>();
  const [activeId, setActiveId] = useState<number>();
  const shown = draft ?? lists;
  const active = shown.flatMap((list) => list.cards).find((card) => card.id === activeId);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Press and hold, so that a swipe still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  /** The card under the pointer, or else the list: its nearest card, or its end. */
  const collisions: CollisionDetection = (args) => {
    const pointer = args.pointerCoordinates;
    if (!pointer) return closestCorners(args);
    const under = pointerWithin(args);
    const card = under.find((hit) => isCardKey(hit.id));
    if (card) return [card];
    const list = shown.find((l) => under.some((hit) => hit.id === listKey(l.id)));
    if (!list) return [];
    const last = list.cards.at(-1);
    const lastRect = last && args.droppableRects.get(cardKey(last.id));
    if (!lastRect || pointer.y > lastRect.bottom) return under;
    const keys = new Set<string | number>(list.cards.map((c) => cardKey(c.id)));
    return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => keys.has(c.id)) });
  };

  function finish() {
    setDraft(undefined);
    setActiveId(undefined);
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

  function dragEnd({ active, over }: DragEndEvent) {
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
      onDragStart={({ active }) => {
        onDragging(true);
        setDraft(lists);
        setActiveId(cardId(active.id));
      }}
      onDragOver={dragOver}
      onDragEnd={dragEnd}
      onDragCancel={cancel}
    >
      <div className={styles.lists}>
        {shown.map((list) => (
          <ListSection key={list.id} list={list} addCard={addCard} />
        ))}
        {children}
      </div>
      <DragOverlay>{active && <div className={`${styles.card} ${styles.lifted}`}>{active.title}</div>}</DragOverlay>
    </DndContext>
  );
}

function ListSection({ list, addCard }: { list: List; addCard: Props['addCard'] }) {
  const { setNodeRef } = useDroppable({ id: listKey(list.id) });
  return (
    <section ref={setNodeRef} className={styles.list} aria-label={list.name}>
      <h2>{list.name}</h2>
      <SortableContext items={list.cards.map((card) => cardKey(card.id))} strategy={verticalListSortingStrategy}>
        <ul>
          {list.cards.map((card) => (
            <CardItem key={card.id} card={card} />
          ))}
        </ul>
      </SortableContext>
      {list.cards.length === 0 && <p className={styles.empty}>No cards yet</p>}
      <AddForm label="New card title" button="Add card" maxLength={200} add={(title) => addCard(list.id, title)} />
    </section>
  );
}

function CardItem({ card }: { card: Card }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: cardKey(card.id) });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <div
        ref={setActivatorNodeRef}
        className={`${styles.card} ${isDragging ? styles.placeholder : ''}`}
        {...attributes}
        {...listeners}
        // A long press would otherwise open the phone's menu.
        onContextMenu={(event) => event.preventDefault()}
      >
        {card.title}
      </div>
    </li>
  );
}
