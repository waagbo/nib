import {
  closestCenter,
  closestCorners,
  DndContext,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState } from "react";
import type { Card, List, ListWithCards, User } from "../../shared/types.js";
import { AddForm } from "../AddForm.js";
import { openCard } from "../cardDrafts.js";
import { showDate, useToday } from "../dates.js";
import { memberParts } from "../memberLabel.js";
import { RenamableTitle } from "../RenamableTitle.js";
import { moveInLists, type Change } from "./changes.js";

const cardKey = (id: number) => `card-${id}`;
const isCardKey = (key: UniqueIdentifier) => String(key).startsWith("card-");
const listKey = (id: number) => `list-${id}`;
const isListKey = (key: UniqueIdentifier) => String(key).startsWith("list-");

// The card under the pointer. In the gaps of a list, the nearest card, so that
// a drop between two cards does not send it to the end. The keyboard has no
// pointer, so then the nearest of all.
const collisions: CollisionDetection = (args) => {
  // A dragged list only changes places with lists.
  if (isListKey(args.active.id)) {
    return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => isListKey(c.id)) });
  }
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
  boardId: number;
  lists: ListWithCards[];
  members: User[];
  pending: Change[];
  onChange: (change: Change) => void;
  onDelete: (list: List) => void;
  onRenamed: (list: List) => void;
  onCardAdded: (card: Card) => void;
  onUnsure: () => void;
}

export function Lists(props: Props) {
  const { lists, pending, onChange } = props;
  // While a card is dragged: the lists as they would be if it were dropped now.
  const [preview, setPreview] = useState<ListWithCards[]>();
  // While a list is dragged, cards are no places to drop it, so they step aside.
  const [draggingList, setDraggingList] = useState(false);
  const shown = preview ?? lists;
  const today = useToday();
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    // Press and hold, so that a swipe still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const card = (key: UniqueIdentifier) => lists.flatMap((l) => l.cards).find((c) => cardKey(c.id) === key);
  const nameOf = (key: UniqueIdentifier) =>
    lists.find((l) => listKey(l.id) === key)?.name ?? card(key)?.title ?? "card";
  /** Where the card would be if it were dropped on `over`. */
  function describePlace(active: UniqueIdentifier, over: UniqueIdentifier | undefined) {
    const to = over === undefined ? undefined : locate(shown, over);
    if (!to) return "outside the lists";
    if (isListKey(active)) return `at place ${shown.indexOf(to.list) + 1} of ${shown.length}`;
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
    setDraggingList(false);
    if (isListKey(active.id)) {
      const from = lists.findIndex((l) => listKey(l.id) === active.id);
      const to = lists.findIndex((l) => listKey(l.id) === over?.id);
      const list = lists[from];
      if (list && to >= 0 && to !== from) onChange({ kind: "list", listId: list.id, position: to, name: list.name });
      return;
    }
    const moving = card(active.id);
    const before = locate(lists, active.id);
    const to = over && locate(shown, over.id);
    if (!moving || !before || !to) return;
    const position = Math.min(to.index, to.list.cards.filter((c) => c.id !== moving.id).length);
    if (to.list.id === before.list.id && position === before.index) return;
    onChange({ kind: "card", cardId: moving.id, listId: to.list.id, position, title: moving.title });
  }

  return (
    <DndContext
      sensors={sensors}
      // About 400px in a second at the very edge, sideways and up or down. The
      // default, five times that, runs past the next list before a finger can leave the edge.
      autoScroll={{ acceleration: 2 }}
      collisionDetection={collisions}
      onDragStart={({ active }) => setDraggingList(isListKey(active.id))}
      onDragOver={dragOver}
      onDragEnd={dragEnd}
      onDragCancel={() => {
        setPreview(undefined);
        setDraggingList(false);
      }}
      accessibility={{
        announcements: {
          onDragStart: ({ active }) => `Picked up ${nameOf(active.id)}.`,
          onDragOver: ({ active, over }) => `${nameOf(active.id)} is ${describePlace(active.id, over?.id)}.`,
          onDragEnd: ({ active, over }) => `Dropped ${nameOf(active.id)} ${describePlace(active.id, over?.id)}.`,
          onDragCancel: ({ active }) => `Stopped moving ${nameOf(active.id)}.`,
        },
      }}
    >
      <SortableContext items={shown.map((list) => listKey(list.id))} strategy={horizontalListSortingStrategy}>
        {shown.map((list) => (
          <ListPanel
            key={list.id}
            boardId={props.boardId}
            onDelete={props.onDelete}
            onRenamed={props.onRenamed}
            onCardAdded={props.onCardAdded}
            onUnsure={props.onUnsure}
            list={list}
            members={props.members}
            deleting={pending.some((change) => change.kind === "deleteList" && change.listId === list.id)}
            // A list's place cannot be told while another is about to go.
            fixed={pending.some((change) => change.kind === "deleteList")}
            draggingList={draggingList}
            today={today}
          />
        ))}
      </SortableContext>
    </DndContext>
  );
}

type PanelProps = Pick<Props, "boardId" | "onDelete" | "onRenamed" | "onCardAdded" | "onUnsure"> & {
  list: ListWithCards;
  members: User[];
  deleting: boolean;
  /** Cannot be dragged. */
  fixed: boolean;
  draggingList: boolean;
  today: string;
};

function ListPanel({ boardId, list, members, deleting, fixed, draggingList, today, onDelete, onRenamed, onCardAdded, onUnsure }: PanelProps) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: listKey(list.id),
    disabled: { draggable: fixed, droppable: deleting },
  });
  const scope = { boardId, listId: list.id, what: `The list "${list.name}"` };
  return (
    <section
      className={isDragging ? "list dragging-list" : "list"}
      aria-label={list.name}
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      inert={deleting}
    >
      <button
        ref={setActivatorNodeRef}
        className="handle"
        {...attributes}
        {...listeners}
        aria-label={`Move list ${list.name}`}
      >
        ⠿
      </button>
      <RenamableTitle
        heading="h2"
        kind="list"
        name={list.name}
        path={`/api/lists/${list.id}`}
        scope={scope}
        onSaved={onRenamed}
        onUnsure={onUnsure}
      >
        <button aria-label="Delete list" onClick={() => onDelete(list)}>
          Delete
        </button>
      </RenamableTitle>
      {deleting && <p role="status">Deleting…</p>}
      <SortableContext id={listKey(list.id)} items={list.cards.map((card) => cardKey(card.id))} strategy={verticalListSortingStrategy}>
        <ul>
          {list.cards.map((card) => (
            <CardItem
              key={card.id}
              card={card}
              assignee={members.find((member) => member.id === card.assigneeId)}
              members={members}
              today={today}
              onOpen={() => openCard(boardId, card)}
              deleting={deleting}
              draggingList={draggingList}
            />
          ))}
        </ul>
      </SortableContext>
      {list.cards.length === 0 && <p className="empty">No cards yet</p>}
      <AddForm
        label={`New card in ${list.name}`}
        // The heading above names the list, and the whole label does not fit.
        placeholder="New card"
        button="Add card"
        path={`/api/lists/${list.id}/cards`}
        field="title"
        scope={scope}
        onSaved={onCardAdded}
        onUnsure={onUnsure}
      />
    </section>
  );
}

interface CardProps {
  card: Card;
  assignee?: User;
  members: User[];
  today: string;
  onOpen: () => void;
  deleting: boolean;
  draggingList: boolean;
}

/** Who has the card. A long name or email is shortened here, not to make the card tall. */
function Assigned({ assignee, members }: { assignee: User; members: User[] }) {
  const { name, email } = memberParts(assignee, members);
  return (
    <span className="assignee">
      <span>Assigned to {name}</span>
      {email && <span> ({email})</span>}
    </span>
  );
}

function CardItem({ card, assignee, members, today, onOpen, deleting, draggingList }: CardProps) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: cardKey(card.id),
    disabled: { draggable: deleting, droppable: deleting || draggingList },
  });
  // From the day after the due date.
  const overdue = card.dueDate !== null && card.dueDate < today;
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}>
      {/* A click that ends a drag does not get here. */}
      <div
        ref={setActivatorNodeRef}
        className={isDragging ? "card dragging" : "card"}
        {...attributes}
        {...listeners}
        onClick={onOpen}
      >
        {card.title}
        {card.dueDate && (
          <span className={overdue ? "due overdue" : "due"}>
            Due {showDate(card.dueDate)}
            {overdue && <strong> · Overdue</strong>}
          </span>
        )}
        {assignee && <Assigned assignee={assignee} members={members} />}
      </div>
      {/* Enter on the card picks it up, so opening has a button of its own. */}
      <button className="open-card" aria-label={`Open card ${card.title}`} data-open-card={card.id} onClick={onOpen} />
    </li>
  );
}
