import {
  closestCorners, DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor,
  useDroppable, useSensor, useSensors, type DragEndEvent, type DragOverEvent,
} from '@dnd-kit/core';
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type Card, type FullBoard, type List } from './api.ts';
import { NewItem } from './NewItem.tsx';

// Cards and Lists have different number ranges. A prefix keeps their drag identifiers apart.
const cardKey = (id: number) => `card-${id}`;
const listKey = (id: number) => `list-${id}`;

/** The List that a drag identifier is in, or is. */
const listAt = (lists: List[], key: string) =>
  lists.find((list) => listKey(list.id) === key || list.cards.some((card) => cardKey(card.id) === key));

export function BoardScreen({ id, onError }: { id: string; onError: (error: unknown) => void }) {
  const [board, setBoard] = useState<FullBoard>();
  const [dragged, setDragged] = useState<Card>();
  const beforeDrag = useRef<FullBoard>(undefined);
  const dragging = useRef(false);
  const latestLoad = useRef(0);
  const lastMove = useRef(Promise.resolve());
  const movesToSave = useRef(0);

  const load = useCallback(async () => {
    const number = ++latestLoad.current;
    try {
      const loaded = await api<FullBoard>('GET', `/boards/${id}`);
      // An old answer must not replace a newer one, or change the Board during a drag.
      // It also must not undo a move that the server does not have yet.
      if (number === latestLoad.current && !dragging.current && movesToSave.current === 0) setBoard(loaded);
    } catch (error) {
      onError(error);
    }
  }, [id, onError]);

  useEffect(() => { void load(); }, [load]);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // A long press starts a drag, so that a swipe can scroll.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  if (!board) return <main />;

  async function add(path: string, body: object) {
    try {
      await api('POST', path, body);
    } catch (error) {
      onError(error);
      throw error;
    }
    await load();
  }

  /** While the drag is over a different List, shows the Card in that List. */
  function dragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    setBoard((current) => {
      const from = current && listAt(current.lists, String(active.id));
      const to = current && listAt(current.lists, String(over.id));
      if (!current || !from || !to || from.id === to.id) return current;
      const card = from.cards.find((c) => cardKey(c.id) === active.id)!;
      const overIndex = to.cards.findIndex((c) => cardKey(c.id) === over.id);
      const below = active.rect.current.translated && active.rect.current.translated.top > over.rect.top;
      const index = overIndex < 0 ? to.cards.length : overIndex + (below ? 1 : 0);
      return {
        ...current,
        lists: current.lists.map((list) => {
          if (list.id === from.id) return { ...list, cards: list.cards.filter((c) => c.id !== card.id) };
          if (list.id === to.id) return { ...list, cards: list.cards.toSpliced(index, 0, card) };
          return list;
        }),
      };
    });
  }

  function dragCancel() {
    dragging.current = false;
    setDragged(undefined);
    setBoard(beforeDrag.current);
    void load();
  }

  function dragEnd({ active, over }: DragEndEvent) {
    const list = board && listAt(board.lists, String(active.id));
    if (!over || !list || !dragged) return dragCancel();
    dragging.current = false;
    setDragged(undefined);

    const from = list.cards.findIndex((c) => cardKey(c.id) === active.id);
    const overIndex = list.cards.findIndex((c) => cardKey(c.id) === over.id);
    const position = overIndex < 0 ? from : overIndex;
    const original = listAt(beforeDrag.current!.lists, String(active.id))!;
    const unchanged = original.id === list.id && original.cards.findIndex((c) => c.id === dragged.id) === position;
    if (unchanged) return void load();

    // Shows the result at once. The load after the move shows what the server has.
    setBoard({
      ...board!,
      lists: board!.lists.map((l) => (l.id === list.id ? { ...l, cards: arrayMove(l.cards, from, position) } : l)),
    });
    const cardId = dragged.id;
    movesToSave.current++;
    latestLoad.current++; // A load that is on its way does not have this move.
    // One move at a time, so that the server gets them in the sequence of the drags.
    lastMove.current = lastMove.current
      .then(() => api('POST', `/cards/${cardId}/move`, { listId: list.id, position }))
      .catch(onError)
      .then(() => {
        movesToSave.current--;
        return load();
      });
  }

  return (
    <main className="board">
      <h1>{board.name}</h1>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={({ active }) => {
          dragging.current = true;
          beforeDrag.current = board;
          setDragged(listAt(board.lists, String(active.id))?.cards.find((c) => cardKey(c.id) === active.id));
        }}
        onDragOver={dragOver}
        onDragEnd={dragEnd}
        onDragCancel={dragCancel}
      >
        <div className="lists">
          {board.lists.map((list) => (
            <ListColumn key={list.id} list={list}
              onAdd={(title) => add(`/lists/${list.id}/cards`, { title })} />
          ))}
          <div className="list add-list">
            <NewItem label="New list" button="Add list" maxLength={100}
              onAdd={(name) => add(`/boards/${board.id}/lists`, { name })} />
          </div>
        </div>
        <DragOverlay>{dragged && <div className="card">{dragged.title}</div>}</DragOverlay>
      </DndContext>
    </main>
  );
}

function ListColumn({ list, onAdd }: { list: List; onAdd: (title: string) => Promise<void> }) {
  const { setNodeRef } = useDroppable({ id: listKey(list.id) });
  return (
    <section className="list" aria-label={list.name}>
      <h2>{list.name}</h2>
      <SortableContext items={list.cards.map((c) => cardKey(c.id))} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef}>
          {list.cards.map((card) => <CardItem key={card.id} card={card} />)}
        </ul>
      </SortableContext>
      <NewItem label="New card" button="Add card" maxLength={200} onAdd={onAdd} />
    </section>
  );
}

function CardItem({ card }: { card: Card }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: cardKey(card.id) });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <div className={isDragging ? 'card placeholder' : 'card'} {...attributes} {...listeners}>{card.title}</div>
    </li>
  );
}
