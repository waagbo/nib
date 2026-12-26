import {
  closestCorners, DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor,
  useDroppable, useSensor, useSensors, type DragEndEvent, type DragOverEvent,
} from '@dnd-kit/core';
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, type Card, type CardChanges, type FullBoard, type List, type ListChanges, type User } from './api.ts';
import { CardDialog } from './CardDialog.tsx';
import { CardFace } from './CardFace.tsx';
import { Members } from './Members.tsx';
import { NameBar } from './NameBar.tsx';
import { NewItem } from './NewItem.tsx';

// Cards and Lists have different number ranges. A prefix keeps their drag identifiers apart.
const cardKey = (id: number) => `card-${id}`;
const listKey = (id: number) => `list-${id}`;

// The Enter key opens a Card. Thus only the Space key starts a drag.
const keyboardCodes = { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter', 'Tab'] };

/** The List that a drag identifier is in, or is. */
const listAt = (lists: List[], key: string) =>
  lists.find((list) => listKey(list.id) === key || list.cards.some((card) => cardKey(card.id) === key));

export function BoardScreen({ id, user, onLeft, onError }: {
  id: string;
  user: User;
  /** The User is no longer a Member of this Board, or the Board is deleted. */
  onLeft: () => void;
  onError: (error: unknown) => void;
}) {
  const [board, setBoard] = useState<FullBoard>();
  const [dragged, setDragged] = useState<Card>();
  const [opened, setOpened] = useState<Card>();
  // The mouse button can come up on a Card after its drag. That click must not open the Card.
  const wasDragged = useRef(false);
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
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes }),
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

  async function changeCard(method: 'PATCH' | 'DELETE', card: Card, changes?: CardChanges) {
    try {
      await api(method, `/cards/${card.id}`, changes);
    } catch (error) {
      // A refused value can mean that the Members changed.
      if (error instanceof ApiError && error.status === 400) void load();
      throw error;
    }
    await load();
  }

  async function invite(email: string) {
    await api('POST', `/boards/${id}/members`, { email });
    await load();
  }

  async function removeMember(member: User) {
    await api('DELETE', `/boards/${id}/members/${member.id}`);
    if (member.id === user.id) onLeft();
    else await load();
  }

  /** A change of the Board or of a List. The caller shows the error. */
  async function sendAndReload(method: 'PATCH' | 'DELETE', path: string, body?: object) {
    await api(method, path, body);
    await load();
  }

  async function deleteList({ id: listId }: List) {
    // The screen can be old: a move is on its way, or a different Member added a Card.
    await lastMove.current;
    const fresh = await api<FullBoard>('GET', `/boards/${id}`);
    const list = fresh.lists.find((l) => l.id === listId);
    if (!list) return load();
    if (list.cards.length > 0 && !confirm(`Delete the list "${list.name}" and its cards?`)) return load();
    await sendAndReload('DELETE', `/lists/${listId}`);
  }

  async function deleteBoard() {
    if (!confirm(`Delete the board "${board!.name}" with its lists and cards?`)) return;
    await api('DELETE', `/boards/${id}`);
    onLeft();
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
      <NameBar heading="h1" name={board.name} onError={onError}
        controls={board.ownerId !== user.id ? undefined : {
          kind: 'board',
          onRename: (name) => sendAndReload('PATCH', `/boards/${board.id}`, { name }),
          actions: [{ text: 'Delete', label: 'Delete board', danger: true, run: deleteBoard }],
        }} />
      <Members board={board} user={user} onInvite={invite} onRemove={removeMember} onError={onError} />
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={({ active }) => {
          dragging.current = true;
          wasDragged.current = true;
          beforeDrag.current = board;
          setDragged(listAt(board.lists, String(active.id))?.cards.find((c) => cardKey(c.id) === active.id));
        }}
        onDragOver={dragOver}
        onDragEnd={dragEnd}
        onDragCancel={dragCancel}
      >
        <div className="lists">
          {board.lists.map((list) => (
            <ListColumn key={list.id} list={list} members={board.members}
              isLast={list.position === board.lists.length - 1}
              onChange={async (changes) => {
                // A move of a Card stops the load. Thus the change waits, and then the screen shows it at once.
                await lastMove.current;
                await sendAndReload('PATCH', `/lists/${list.id}`, changes);
              }}
              onDelete={() => deleteList(list)}
              onError={onError}
              onOpen={(card) => setOpened(card)}
              onPress={() => { wasDragged.current = false; }}
              wasDragged={() => wasDragged.current}
              onAdd={(title) => add(`/lists/${list.id}/cards`, { title })} />
          ))}
          <div className="list add-list">
            <NewItem label="New list" button="Add list" maxLength={100}
              onAdd={(name) => add(`/boards/${board.id}/lists`, { name })} />
          </div>
        </div>
        <DragOverlay>{dragged && <div className="card"><CardFace card={dragged} members={board.members} /></div>}</DragOverlay>
      </DndContext>
      {opened && (
        <CardDialog key={opened.id} card={opened} members={board.members} onError={onError} onClose={() => setOpened(undefined)}
          onSave={(changes) => changeCard('PATCH', opened, changes)}
          onDelete={() => changeCard('DELETE', opened)} />
      )}
    </main>
  );
}

/** How a Card on the Board opens. */
interface OpenHandlers {
  onOpen: (card: Card) => void;
  /** A pointer goes down on a Card, so a new click starts. */
  onPress: () => void;
  wasDragged: () => boolean;
}

function ListColumn({ list, members, isLast, onAdd, onChange, onDelete, onError, ...openHandlers }: OpenHandlers & {
  list: List;
  members: User[];
  isLast: boolean;
  onAdd: (title: string) => Promise<void>;
  onChange: (changes: ListChanges) => Promise<void>;
  onDelete: () => Promise<void>;
  onError: (error: unknown) => void;
}) {
  const { setNodeRef } = useDroppable({ id: listKey(list.id) });
  return (
    <section className="list" aria-label={list.name}>
      <NameBar heading="h2" name={list.name} onError={onError}
        controls={{
          kind: 'list',
          listName: list.name,
          onRename: (name) => onChange({ name }),
          actions: [
            {
              text: '←', arrow: true, label: `Move list ${list.name} left`, disabled: list.position === 0,
              run: () => onChange({ position: list.position - 1 }),
            },
            {
              text: '→', arrow: true, label: `Move list ${list.name} right`, disabled: isLast,
              run: () => onChange({ position: list.position + 1 }),
            },
            {
              text: 'Delete', label: `Delete list ${list.name}`, danger: true,
              run: onDelete,
            },
          ],
        }} />
      <SortableContext items={list.cards.map((c) => cardKey(c.id))} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef}>
          {list.cards.map((card) => <CardItem key={card.id} card={card} members={members} {...openHandlers} />)}
        </ul>
      </SortableContext>
      <NewItem label="New card" button="Add card" maxLength={200} onAdd={onAdd} />
    </section>
  );
}

function CardItem({ card, members, onOpen, onPress, wasDragged }: OpenHandlers & { card: Card; members: User[] }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: cardKey(card.id) });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}>
      <div className={isDragging ? 'card placeholder' : 'card'} {...attributes} {...listeners}
        onPointerDownCapture={onPress}
        // A click without a pointer has no detail, and it cannot be the end of a drag.
        onClick={(event) => { if (event.detail === 0 || !wasDragged()) onOpen(card); }}
        onKeyDown={(event) => {
          listeners?.onKeyDown(event);
          // During a drag, the Enter key drops the Card.
          if (event.key !== 'Enter' || event.repeat || isDragging) return;
          // Without this, the key would also go to the field that gets the focus.
          event.preventDefault();
          onOpen(card);
        }}>
        <CardFace card={card} members={members} />
      </div>
    </li>
  );
}
