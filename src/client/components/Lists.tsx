import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  pointerWithin,
  rectIntersection,
  TouchSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import {
  horizontalListSortingStrategy,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useRef, useState } from 'react';
import { LIMITS, type BoardDetail, type Card, type ListWithCards, type User } from '../../shared/types';
import { request } from '../api';
import { moveCard, moveList } from '../move';
import { navigate } from '../router';
import type { useBoard } from '../useBoard';
import { CardFace } from './CardFace';
import { AddForm, EditableName } from './common';

type State = ReturnType<typeof useBoard> & { board: BoardDetail };

const listKey = (id: number) => `list-${id}`;
const cardKey = (id: number) => `card-${id}`;
const parseKey = (key: string | number) => {
  const [type, id] = String(key).split('-');
  return { type: type as 'list' | 'card', id: Number(id) };
};

/** The list that an item is in (for a card) or is (for a list). */
function listOf(board: BoardDetail, key: string | number): ListWithCards | undefined {
  const { type, id } = parseKey(key);
  return board.lists.find((list) => (type === 'list' ? list.id === id : list.cards.some((c) => c.id === id)));
}

const isList = (key: string | number) => parseKey(key).type === 'list';

const collisions: CollisionDetection = (args) => {
  if (isList(args.active.id)) {
    return closestCenter({ ...args, droppableContainers: args.droppableContainers.filter((c) => isList(c.id)) });
  }
  // Go by what is under the pointer; the keyboard has none, so use the middle of the card.
  const { left, top, width, height } = args.collisionRect;
  const point = args.pointerCoordinates ?? { x: left + width / 2, y: top + height / 2 };
  const hits = pointerWithin({ ...args, pointerCoordinates: point });
  const card = hits.find((hit) => !isList(hit.id));
  if (card) return [card];
  const list = hits[0];
  if (!list) return rectIntersection(args);
  // Over a list but between cards: take the nearest card in it, unless below them all.
  const inList = args.droppableContainers.filter((c) => c.data.current?.sortable?.containerId === list.id);
  const bottoms = inList.map((c) => args.droppableRects.get(c.id)?.bottom ?? 0);
  if (inList.length === 0 || point.y > Math.max(...bottoms)) return [list];
  return closestCenter({ ...args, droppableContainers: inList });
};

/**
 * Where the arrow keys take what is being dragged: left and right step from list
 * to list, up and down from card to card within a list.
 */
function keyboardMoves(board: { current: BoardDetail }): KeyboardCoordinateGetter {
  return (event, { context }) => {
    const across = event.code === 'ArrowLeft' ? -1 : event.code === 'ArrowRight' ? 1 : 0;
    const along = event.code === 'ArrowUp' ? -1 : event.code === 'ArrowDown' ? 1 : 0;
    if (!across && !along) return;
    event.preventDefault();

    const { active, over, collisionRect, droppableRects } = context;
    if (!active || !collisionRect) return;
    const draggingList = isList(active.id);
    const { lists } = board.current;
    const here = listOf(board.current, draggingList ? (over?.id ?? active.id) : active.id);
    if (!here) return;
    const indexIn = (list: ListWithCards, key?: string | number) =>
      list.cards.findIndex((c) => cardKey(c.id) === key);
    const rectOf = (card?: Card) => card && droppableRects.get(cardKey(card.id));

    if (along) {
      if (draggingList) return;
      const hovered = indexIn(here, over?.id);
      const own = indexIn(here, active.id);
      const index = (hovered < 0 ? own : hovered) + along;
      const rect = rectOf(here.cards[index]);
      if (!rect) return;
      return { x: rect.left, y: index > own ? rect.bottom - collisionRect.height : rect.top };
    }

    const next = lists[lists.indexOf(here) + across];
    const listRect = next && droppableRects.get(listKey(next.id));
    if (!next || !listRect) return;
    if (draggingList) return { x: listRect.left, y: listRect.top };

    const targetRect = rectOf(next.cards[indexIn(here, active.id)]);
    if (targetRect) return { x: targetRect.left, y: targetRect.top };
    const lastRect = rectOf(next.cards.at(-1));
    return {
      x: listRect.left + (listRect.width - collisionRect.width) / 2,
      y: lastRect ? lastRect.bottom + 4 - collisionRect.height / 2 : listRect.top + 40,
    };
  };
}

export function Lists({ state }: { state: State }) {
  const { board, setBoard, mutate, setDragging, reload } = state;
  const [active, setActive] = useState<string | null>(null);
  const [addingList, setAddingList] = useState(false);
  const before = useRef<BoardDetail>(board);
  const latest = useRef(board);
  latest.current = board;
  const [coordinateGetter] = useState(() => keyboardMoves(latest));

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Press and hold to drag on touch screens, so that swiping still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    // Space picks up and drops; Enter is left for opening a card.
    useSensor(KeyboardSensor, {
      coordinateGetter,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] },
    }),
  );

  const onDragStart = ({ active }: DragStartEvent) => {
    before.current = board;
    setDragging(true);
    setActive(String(active.id));
  };

  // While a card is dragged over another list, show it there.
  const onDragOver = ({ active, over }: DragOverEvent) => {
    const card = parseKey(active.id);
    if (!over || card.type !== 'card') return;
    setBoard((current) => {
      if (!current) return current;
      const from = listOf(current, active.id);
      const to = listOf(current, over.id);
      if (!from || !to || from.id === to.id) return current;
      const overIndex = to.cards.findIndex((c) => cardKey(c.id) === over.id);
      const below =
        active.rect.current.translated && active.rect.current.translated.top > over.rect.top + over.rect.height / 2;
      const index = overIndex < 0 ? to.cards.length : overIndex + (below ? 1 : 0);
      return moveCard(current, card.id, to.id, index);
    });
  };

  const cancel = () => {
    setActive(null);
    setDragging(false);
    setBoard(before.current);
    void reload();
  };

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return cancel();
    setActive(null);
    setDragging(false);
    const { type, id } = parseKey(active.id);

    if (type === 'list') {
      const from = board.lists.findIndex((l) => l.id === id);
      const to = board.lists.findIndex((l) => l.id === listOf(board, over.id)?.id);
      if (to < 0 || from === to) return void reload();
      void mutate(
        () => request('PATCH', `/lists/${id}`, { position: to }),
        (b) => moveList(b, id, to),
      );
      return;
    }

    const list = listOf(board, active.id);
    const start = listOf(before.current, active.id);
    if (!list || !start) return cancel();
    const current = list.cards.findIndex((c) => c.id === id);
    const overIndex = list.cards.findIndex((c) => cardKey(c.id) === over.id);
    const to = overIndex < 0 ? current : overIndex;
    if (list.id === start.id && start.cards.findIndex((c) => c.id === id) === to) {
      setBoard(before.current);
      return void reload();
    }
    void mutate(
      () => request('POST', `/cards/${id}/move`, { listId: list.id, position: to }),
      (b) => moveCard(b, id, list.id, to),
    );
  };

  const activeItem = active ? parseKey(active) : null;
  const activeCard =
    activeItem?.type === 'card' ? board.lists.flatMap((l) => l.cards).find((c) => c.id === activeItem.id) : undefined;
  const activeList = activeItem?.type === 'list' ? board.lists.find((l) => l.id === activeItem.id) : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisions}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragEnd={onDragEnd}
      onDragCancel={cancel}
    >
      <div className={active ? 'lists dragging' : 'lists'}>
        <SortableContext items={board.lists.map((l) => listKey(l.id))} strategy={horizontalListSortingStrategy}>
          {board.lists.map((list) => (
            <ListColumn key={list.id} list={list} members={board.members} state={state} />
          ))}
        </SortableContext>
        <div className="list new-list">
          {addingList ? (
            <AddForm
              autoFocus
              label="Name of the list"
              button="Add list"
              maxLength={LIMITS.listName}
              onCancel={() => setAddingList(false)}
              onAdd={(name) => mutate(() => request('POST', `/boards/${board.id}/lists`, { name }))}
            />
          ) : (
            <button className="add-button" onClick={() => setAddingList(true)}>+ Add a list</button>
          )}
        </div>
      </div>
      <DragOverlay>
        {activeCard && (
          <div className="card overlay">
            <CardFace card={activeCard} members={board.members} />
          </div>
        )}
        {activeList && (
          <div className="list overlay">
            <div className="list-head"><strong>{activeList.name}</strong></div>
            <ul className="cards">
              {activeList.cards.map((card) => (
                <li key={card.id} className="card"><CardFace card={card} members={board.members} /></li>
              ))}
            </ul>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function ListColumn({ list, members, state }: { list: ListWithCards; members: User[]; state: State }) {
  const { board, mutate } = state;
  const [adding, setAdding] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const sortable = useSortable({ id: listKey(list.id) });

  const remove = () => {
    const count = list.cards.length;
    const what = count ? ` and its ${count} ${count === 1 ? 'card' : 'cards'}` : '';
    if (!confirm(`Delete the list "${list.name}"${what}?`)) return;
    void mutate(
      () => request('DELETE', `/lists/${list.id}`),
      (b) => ({ ...b, lists: b.lists.filter((l) => l.id !== list.id) }),
    );
  };
  const rename = (name: string) =>
    mutate(
      () => request('PATCH', `/lists/${list.id}`, { name }),
      (b) => ({ ...b, lists: b.lists.map((l) => (l.id === list.id ? { ...l, name } : l)) }),
    );

  return (
    <section
      ref={sortable.setNodeRef}
      className={sortable.isDragging ? 'list placeholder' : 'list'}
      style={{ transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition }}
      aria-label={list.name}
    >
      <div className="list-head" {...(renaming ? {} : sortable.listeners)}>
        <button
          ref={sortable.setActivatorNodeRef}
          type="button"
          className="icon grip"
          {...sortable.attributes}
          aria-label={`Move list ${list.name}`}
        >
          ⠿
        </button>
        <h2>
          <EditableName value={list.name} label="list name" maxLength={LIMITS.listName} onSave={rename} onEditing={setRenaming} />
        </h2>
        <span className="count">{list.cards.length}</span>
        <button type="button" className="icon" aria-label={`Delete list ${list.name}`} onClick={remove}>✕</button>
      </div>
      <SortableContext
        id={listKey(list.id)}
        items={list.cards.map((c) => cardKey(c.id))}
        strategy={verticalListSortingStrategy}
      >
        <ul className="cards">
          {list.cards.map((card) => (
            <SortableCard key={card.id} card={card} members={members} boardId={board.id} />
          ))}
        </ul>
      </SortableContext>
      {adding ? (
        <AddForm
          autoFocus
          label="Title of the card"
          button="Add card"
          maxLength={LIMITS.cardTitle}
          onCancel={() => setAdding(false)}
          onAdd={(title) => mutate(() => request('POST', `/lists/${list.id}/cards`, { title }))}
        />
      ) : (
        <button className="add-button" onClick={() => setAdding(true)}>+ Add a card</button>
      )}
    </section>
  );
}

function SortableCard({ card, members, boardId }: { card: Card; members: User[]; boardId: number }) {
  const sortable = useSortable({ id: cardKey(card.id) });
  const open = () => navigate(`/boards/${boardId}/cards/${card.id}`);
  return (
    <li
      ref={sortable.setNodeRef}
      className={sortable.isDragging ? 'card placeholder' : 'card'}
      style={{ transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition }}
      {...sortable.attributes}
      {...sortable.listeners}
      onClick={open}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !sortable.isDragging) {
          event.preventDefault();
          open();
        } else {
          sortable.listeners?.onKeyDown?.(event);
        }
      }}
    >
      <CardFace card={card} members={members} />
    </li>
  );
}
