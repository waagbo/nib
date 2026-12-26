import {
  closestCenter,
  closestCorners,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import type { Card, ListWithCards } from "../../shared/types.js";
import { AddForm } from "../AddForm.js";
import { moveInLists, type Move } from "./moves.js";

const cardKey = (id: number) => `card-${id}`;
const isCardKey = (key: UniqueIdentifier) => String(key).startsWith("card-");
const listKey = (id: number) => `list-${id}`;

// The card under the pointer. In the gaps of a list, the nearest card, so that
// a drop between two cards does not send it to the end. The keyboard has no
// pointer, so then the nearest of all.
const collisions: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  const card = under.find((hit) => isCardKey(hit.id));
  if (card) return [card];
  const [list] = under;
  if (!list) return closestCorners(args);
  const cards = args.droppableContainers.filter((c) => c.data.current?.sortable?.containerId === list.id);
  const bottom = Math.max(...cards.map((c) => args.droppableRects.get(c.id)?.bottom ?? 0));
  if (args.pointerCoordinates!.y >= bottom) return under;
  return closestCenter({ ...args, droppableContainers: cards });
};

/** The list and place that a card or list id stands for. */
function locate(lists: ListWithCards[], key: UniqueIdentifier) {
  for (const list of lists) {
    if (listKey(list.id) === key) return { list, index: list.cards.length };
    const index = list.cards.findIndex((card) => cardKey(card.id) === key);
    if (index >= 0) return { list, index };
  }
}

interface Props {
  lists: ListWithCards[];
  onMove: (move: Move, title: string) => void;
  onCardAdded: (card: Card) => void;
  onUnsure: () => void;
}

export function Lists({ lists, onMove, onCardAdded, onUnsure }: Props) {
  // While a card is dragged: the lists as they would be if it were dropped now.
  const [preview, setPreview] = useState<ListWithCards[]>();
  const shown = preview ?? lists;
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    // Press and hold, so that a swipe still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const card = (key: UniqueIdentifier) => lists.flatMap((l) => l.cards).find((c) => cardKey(c.id) === key);
  const cardTitle = (key: UniqueIdentifier) => card(key)?.title ?? "card";
  /** Where the card would be if it were dropped on `over`. */
  function describePlace(active: UniqueIdentifier, over: UniqueIdentifier | undefined) {
    const to = over === undefined ? undefined : locate(shown, over);
    if (!to) return "outside the lists";
    const others = to.list.cards.filter((c) => cardKey(c.id) !== active).length;
    return `at place ${Math.min(to.index, others) + 1} of ${others + 1} in ${to.list.name}`;
  }

  function dragOver({ active, over }: DragOverEvent) {
    const moving = card(active.id);
    if (!over || !moving) return;
    const from = locate(shown, active.id);
    const to = locate(shown, over.id);
    if (!from || !to) return;
    // Within one list the sortable list shows the gap itself, except below the
    // last card, where `over` is the list: there the card goes to the end.
    const below = over.id === listKey(to.list.id) && from.index < from.list.cards.length - 1;
    if (from.list.id === to.list.id && !below) return;
    setPreview(moveInLists(shown, { cardId: moving.id, listId: to.list.id, position: to.index }));
  }

  function dragEnd({ active, over }: DragEndEvent) {
    setPreview(undefined);
    const moving = card(active.id);
    const before = locate(lists, active.id);
    const to = over && locate(shown, over.id);
    if (!moving || !before || !to) return;
    const position = Math.min(to.index, to.list.cards.filter((c) => c.id !== moving.id).length);
    if (to.list.id === before.list.id && position === before.index) return;
    onMove({ cardId: moving.id, listId: to.list.id, position }, moving.title);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisions}
      onDragOver={dragOver}
      onDragEnd={dragEnd}
      onDragCancel={() => setPreview(undefined)}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) => `Picked up ${cardTitle(active.id)}.`,
          onDragOver: ({ active, over }) => `${cardTitle(active.id)} is ${describePlace(active.id, over?.id)}.`,
          onDragEnd: ({ active, over }) => `Dropped ${cardTitle(active.id)} ${describePlace(active.id, over?.id)}.`,
          onDragCancel: ({ active }) => `Stopped moving ${cardTitle(active.id)}.`,
        },
      }}
    >
      {shown.map((list) => (
        <ListPanel key={list.id} list={list} onCardAdded={onCardAdded} onUnsure={onUnsure} />
      ))}
    </DndContext>
  );
}

type PanelProps = { list: ListWithCards } & Pick<Props, "onCardAdded" | "onUnsure">;

function ListPanel({ list, onCardAdded, onUnsure }: PanelProps) {
  const { setNodeRef } = useDroppable({ id: listKey(list.id) });
  return (
    <section className="list" aria-label={list.name} ref={setNodeRef}>
      <h2>{list.name}</h2>
      <SortableContext id={listKey(list.id)} items={list.cards.map((card) => cardKey(card.id))} strategy={verticalListSortingStrategy}>
        <ul>
          {list.cards.map((card) => (
            <CardItem key={card.id} card={card} />
          ))}
        </ul>
      </SortableContext>
      {list.cards.length === 0 && <p className="empty">No cards yet</p>}
      <AddForm
        label={`New card in ${list.name}`}
        button="Add card"
        path={`/api/lists/${list.id}/cards`}
        field="title"
        onSaved={onCardAdded}
        onUnsure={onUnsure}
      />
    </section>
  );
}

function CardItem({ card }: { card: Card }) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: cardKey(card.id),
  });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <div ref={setActivatorNodeRef} className={isDragging ? "card dragging" : "card"} {...attributes} {...listeners}>
        {card.title}
      </div>
    </li>
  );
}
