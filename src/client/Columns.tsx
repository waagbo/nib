import {
  closestCenter,
  closestCorners,
  DndContext,
  DragOverlay,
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
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { useState, type FormEvent } from "react";
import type { BoardContents } from "../shared/types";
import { api } from "./api";
import { CardFace } from "./CardTile";
import tile from "./CardTile.module.css";
import styles from "./Columns.module.css";
import { useToday } from "./dates";
import { ListColumn } from "./ListColumn";
import { findCard, moveCard, type Lists } from "./moves";
import ui from "./ui.module.css";
import type { Change } from "./useBoard";

const numberOf = (id: UniqueIdentifier) => Number(String(id).split("-")[1]);
const isList = (id: UniqueIdentifier) => String(id).startsWith("list-");

const listOf = (lists: Lists, id: UniqueIdentifier) =>
  lists.find((list) => (isList(id) ? list.id === numberOf(id) : list.cards.some((card) => card.id === numberOf(id))));

/** The list under the pointer decides, and within it the nearest card. */
const collisions: CollisionDetection = (args) => {
  const list = pointerWithin(args).find((hit) => isList(hit.id));
  if (!list) return closestCorners(args);
  const container = args.droppableContainers.find((c) => c.id === list.id)!;
  const inside = args.droppableContainers.filter((c) => {
    const rect = c.rect.current;
    const box = container.rect.current;
    return !isList(c.id) && rect && box && rect.left >= box.left && rect.right <= box.right;
  });
  const cards = closestCenter({ ...args, droppableContainers: inside });
  return cards.length ? cards : [list];
};

type Props = { board: BoardContents; change: Change; onOpen: (cardId: number) => void };

export function Columns({ board, change, onOpen }: Props) {
  /** The lists as they look while a card is in the air. */
  const [dragged, setDragged] = useState<{ cardId: number; lists: Lists }>();
  const [name, setName] = useState("");
  const today = useToday();
  const lists = dragged?.lists ?? board.lists;
  const lifted = dragged && findCard(dragged.lists, dragged.cardId);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // A swipe scrolls, and press and hold lifts a card.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], end: ["Space", "Enter"], cancel: ["Escape"] },
    }),
  );
  // Slow enough on a touch screen to stop at the list you want.
  const touch = matchMedia("(pointer: coarse)").matches;

  function over({ active, over }: DragOverEvent) {
    if (!dragged || !over) return;
    const from = listOf(dragged.lists, active.id);
    const to = listOf(dragged.lists, over.id);
    if (!from || !to || from.id === to.id) return;
    const at = isList(over.id) ? to.cards.length : to.cards.findIndex((card) => card.id === numberOf(over.id));
    setDragged({ cardId: dragged.cardId, lists: moveCard(dragged.lists, dragged.cardId, to.id, at) });
  }

  function end({ over }: DragEndEvent) {
    setDragged(undefined);
    if (!dragged || !over) return;
    const { cardId } = dragged;
    const list = listOf(dragged.lists, `card-${cardId}`)!;
    const from = list.cards.findIndex((card) => card.id === cardId);
    const onCard = !isList(over.id) ? list.cards.findIndex((card) => card.id === numberOf(over.id)) : -1;
    const position = onCard < 0 ? from : arrayMove(list.cards, from, onCard).findIndex((card) => card.id === cardId);

    const original = listOf(board.lists, `card-${cardId}`);
    if (original?.id === list.id && original.cards.findIndex((card) => card.id === cardId) === position) return;
    void change(
      () => api("POST", `/api/cards/${cardId}/move`, { listId: list.id, position }),
      (current) => ({ ...current, lists: moveCard(current.lists, cardId, list.id, position) }),
    );
  }

  async function addList(event: FormEvent) {
    event.preventDefault();
    setName("");
    const added = await change(() => api("POST", `/api/boards/${board.id}/lists`, { name }));
    if (!added) setName((typed) => typed || name);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisions}
      autoScroll={touch ? { acceleration: 2, threshold: { x: 0.15, y: 0.15 } } : true}
      onDragStart={({ active }) => setDragged({ cardId: numberOf(active.id), lists: board.lists })}
      onDragOver={over}
      onDragEnd={end}
      onDragCancel={() => setDragged(undefined)}
    >
      <div className={styles.columns}>
        {lists.map((list, index) => (
          <ListColumn
            key={list.id}
            list={list}
            index={index}
            count={lists.length}
            members={board.members}
            today={today}
            change={change}
            onOpen={onOpen}
          />
        ))}
        <form className={styles.add} onSubmit={addList}>
          <div className={ui.stack}>
            <input
              aria-label="New list"
              placeholder="New list"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={100}
            />
            <button type="submit">Add list</button>
          </div>
        </form>
      </div>
      <DragOverlay>
        {lifted && (
          <div className={`${tile.card} ${styles.lifted}`}>
            <CardFace card={lifted} members={board.members} today={today} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}
