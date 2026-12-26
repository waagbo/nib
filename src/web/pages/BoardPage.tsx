import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useState, type FormEvent } from 'react';
import { LIMITS, type FullBoard, type User } from '../../shared/types';
import { api } from '../api';
import { CardDialog } from '../components/CardDialog';
import { CardFace } from '../components/CardTile';
import cardStyles from '../components/CardTile.module.css';
import { ListColumn } from '../components/ListColumn';
import { MembersDialog } from '../components/MembersDialog';
import { useToday } from '../dates';
import { collisions, locate, moveCard, type Lists } from '../drag';
import { useBoard } from '../useBoard';
import styles from './BoardPage.module.css';

interface Props {
  boardId: number;
  user: User;
  session: number;
  onGone: (message: string) => void;
}

const cardId = (id: unknown) => Number(String(id).slice(5));

export function BoardPage({ boardId, user, session, onGone }: Props) {
  const { board, error, clearError, change } = useBoard(boardId, session, onGone);
  const today = useToday();
  const [openCard, setOpenCard] = useState<number | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const [newList, setNewList] = useState('');
  const [boardName, setBoardName] = useState<string | null>(null);
  /** The lists as they look while a card is being dragged. */
  const [drag, setDrag] = useState<{ cardId: number; lists: Lists } | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // A swipe scrolls. Press and hold lifts.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] },
    }),
  );

  if (!board) {
    return <p className={styles.loading}>{error || 'Loading…'}</p>;
  }

  const lists = drag?.lists ?? board.lists;
  const cards = lists.flatMap((list) => list.cards);
  const dragged = cards.find((card) => card.id === drag?.cardId);
  const opened = cards.find((card) => card.id === openCard);
  const owner = board.ownerId === user.id;

  // What a screen reader hears while a card is moved.
  const nameOf = (id: unknown) =>
    String(id).startsWith('list-')
      ? `the list ${lists.find((l) => l.id === cardId(id))?.name}`
      : (cards.find((c) => c.id === cardId(id))?.title ?? 'a card');
  const announcements = {
    onDragStart: ({ active }: DragStartEvent) => `Lifted ${nameOf(active.id)}.`,
    onDragOver: ({ active, over }: DragOverEvent) =>
      over ? `${nameOf(active.id)} is over ${nameOf(over.id)}.` : undefined,
    onDragEnd: ({ active }: DragEndEvent) => `Dropped ${nameOf(active.id)}.`,
    onDragCancel: ({ active }: DragEndEvent) => `Put ${nameOf(active.id)} back.`,
  };

  /** The list, and the place in it, that the card is over. */
  function target({ active, over }: DragOverEvent | DragEndEvent) {
    if (!over) return null;
    const listId: number = over.data.current!.listId;
    const list = lists.find((l) => l.id === listId);
    if (!list) return null;
    if (String(over.id).startsWith('list-')) return { listId, index: list.cards.length };
    const index = list.cards.findIndex((c) => c.id === cardId(over.id));
    const rect = active.rect.current.translated;
    const below = rect !== null && rect.top > over.rect.top + over.rect.height / 2;
    const entering = locate(lists, cardId(active.id))?.listId !== listId;
    return { listId, index: entering && below ? index + 1 : index };
  }

  function dragOver(event: DragOverEvent) {
    const id = cardId(event.active.id);
    const to = target(event);
    // Within one list the cards make room by themselves.
    if (!to || locate(lists, id)?.listId === to.listId) return;
    setDrag({ cardId: id, lists: moveCard(lists, id, to.listId, to.index) });
  }

  function dragEnd(event: DragEndEvent) {
    const id = cardId(event.active.id);
    const to = target(event);
    setDrag(null);
    const before = locate(board!.lists, id);
    if (!to || !before) return;
    const here = locate(lists, id)!;
    const list = lists.find((l) => l.id === here.listId)!;
    const index =
      to.listId === here.listId ? Math.min(to.index, list.cards.length - 1) : here.index;
    if (before.listId === here.listId && before.index === index) return;
    void change({
      preview: (current: FullBoard) => ({
        ...current,
        lists: moveCard(current.lists, id, here.listId, index),
      }),
      request: () => api('POST', `/cards/${id}/move`, { listId: here.listId, position: index }),
    });
  }

  async function addList(event: FormEvent) {
    event.preventDefault();
    const name = newList.trim();
    if (!name) return;
    setNewList('');
    const problem = await change({
      request: () => api('POST', `/boards/${boardId}/lists`, { name }),
    });
    if (problem) setNewList((current) => current || name);
  }

  async function renameBoard(event: FormEvent) {
    event.preventDefault();
    const name = boardName?.trim();
    setBoardName(null);
    if (name && name !== board!.name) {
      await change({ request: () => api('PATCH', `/boards/${boardId}`, { name }) });
    }
  }

  async function deleteBoard() {
    if (!window.confirm(`Delete the board "${board!.name}" with all its lists and cards?`)) return;
    try {
      await api('DELETE', `/boards/${boardId}`);
      onGone('');
    } catch (failure) {
      // Sends it through the queue, which shows the message and reloads.
      void change({ request: () => Promise.reject(failure) });
    }
  }

  return (
    <div className={styles.page}>
      <div className={styles.bar}>
        {boardName === null ? (
          <h1>{board.name}</h1>
        ) : (
          <form className={styles.rename} onSubmit={renameBoard}>
            <input
              aria-label="Board name"
              autoFocus
              required
              value={boardName}
              maxLength={LIMITS.name}
              onChange={(e) => setBoardName(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setBoardName(null)}
            />
            <button className="primary">Save</button>
            <button type="button" onClick={() => setBoardName(null)}>Cancel</button>
          </form>
        )}
        <span className="spacer" />
        <button onClick={() => setShowMembers(true)}>Members ({board.members.length})</button>
        {owner && (
          <>
            <button onClick={() => setBoardName(board.name)}>Rename</button>
            <button className="danger" onClick={deleteBoard}>Delete board</button>
          </>
        )}
      </div>

      {error && (
        <div className={styles.error} role="alert">
          <span>{error}</span>
          <button onClick={clearError}>OK</button>
        </div>
      )}

      <DndContext
        sensors={sensors}
        accessibility={{ announcements }}
        collisionDetection={collisions}
        // Slow enough at the edge of a phone to stop at the list you want.
        autoScroll={{ acceleration: 2, threshold: { x: 0.2, y: 0.2 } }}
        onDragStart={({ active }) => setDrag({ cardId: cardId(active.id), lists: board.lists })}
        onDragOver={dragOver}
        onDragEnd={dragEnd}
        onDragCancel={() => setDrag(null)}
      >
        <div className={styles.lists}>
          {lists.map((list, index) => (
            <ListColumn
              key={list.id}
              list={list}
              first={index === 0}
              last={index === lists.length - 1}
              members={board.members}
              today={today}
              onOpen={setOpenCard}
              change={change}
            />
          ))}
          <form className={styles.newList} onSubmit={addList}>
            <input
              aria-label="Name of the new list"
              placeholder="Name of the new list"
              value={newList}
              maxLength={LIMITS.name}
              onChange={(e) => setNewList(e.target.value)}
            />
            <button>Add list</button>
          </form>
        </div>
        <DragOverlay>
          {dragged && (
            <div className={`${cardStyles.card} ${styles.lifted}`}>
              <CardFace
                card={dragged}
                assignee={board.members.find((m) => m.id === dragged.assigneeId)}
                today={today}
              />
            </div>
          )}
        </DragOverlay>
      </DndContext>

      {opened && (
        <CardDialog
          key={opened.id}
          card={opened}
          members={board.members}
          change={change}
          // A save can finish after another card has been opened.
          onClose={() => setOpenCard((current) => (current === opened.id ? null : current))}
        />
      )}
      {showMembers && (
        <MembersDialog
          board={board}
          user={user}
          change={change}
          onClose={() => setShowMembers(false)}
          onLeft={() => onGone('')}
        />
      )}
    </div>
  );
}
