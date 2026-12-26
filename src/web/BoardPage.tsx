import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { useRef, useState } from 'react';
import type { Card, User } from '../shared/api';
import { AddForm } from './AddForm';
import { api, deleteIfPresent } from './api';
import { BoardList } from './BoardList';
import { CardDialog } from './CardDialog';
import { CardFace } from './CardFace';
import { DeleteButton } from './DeleteButton';
import { Members } from './Members';
import { inOrder } from './queue';
import { Rename } from './Rename';
import { navigate } from './router';
import { saveName } from './saveName';
import styles from './BoardPage.module.css';
import { collisionDetection, keyboardCoordinates, moveForDrop } from './drag';
import { useBoard } from './useBoard';
import { useToday } from './useToday';

export function BoardPage({ boardId, user }: { boardId: number; user: User }) {
  const { board, error, load, reload, show, moveCard, moveList, deleteList } = useBoard(boardId);
  const today = useToday();
  /** The card as it was when the member opened it. */
  const [opened, setOpened] = useState<Card>();
  const latestBoard = useRef(board);
  latestBoard.current = board;
  const sensors = useSensors(
    // A click is not a drag.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // A tap is not a drag, and a swipe scrolls. A finger must hold the card to pick it up.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    // Enter stays free to open the card.
    useSensor(KeyboardSensor, {
      coordinateGetter: keyboardCoordinates(() => latestBoard.current!),
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter', 'Tab'] },
    }),
  );

  const [draggedId, setDraggedId] = useState<number>();

  if (!board) return error ? <p role="alert">{error}</p> : null;

  const dragged = board.lists.flatMap((list) => list.cards).find((card) => card.id === draggedId);

  function drop(event: DragEndEvent) {
    setDraggedId(undefined);
    const body = moveForDrop(board!, event);
    if (body) moveCard(Number(event.active.id), body);
  }

  return (
    <main>
      <h1 className={styles.name}>{board.name}</h1>
      {board.ownerId === user.id && (
        <div className={styles.actions}>
          <Rename
            name={board.name}
            button="Rename board"
            label="Rename board"
            field="New board name"
            onRename={(name) =>
              saveName(`/api/boards/${boardId}`, { name }, () => show((b) => ({ ...b, name: name.trim() })), load)
            }
          />
          <DeleteButton
            button="Delete board"
            label="Delete board"
            question={`Delete the board "${board.name}" with its lists and cards?`}
            onDelete={async () => {
              await inOrder(() => deleteIfPresent(`/api/boards/${boardId}`));
              navigate('/');
            }}
          />
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <Members board={board} user={user} onChange={load} />
      <DndContext
        sensors={sensors}
        // The default speed goes past a list on a phone before the finger can leave the edge.
        autoScroll={{ acceleration: 3 }}
        collisionDetection={collisionDetection}
        onDragStart={({ active }) => setDraggedId(Number(active.id))}
        onDragCancel={() => setDraggedId(undefined)}
        onDragEnd={drop}
      >
        <div className={styles.lists}>
          {board.lists.map((list) => (
            <BoardList
              key={list.id}
              list={list}
              isLast={list.position === board.lists.length - 1}
              onMove={(position) => moveList(list.id, position)}
              onRenamed={(name) =>
                show((b) => ({ ...b, lists: b.lists.map((l) => (l.id === list.id ? { ...l, name } : l)) }))
              }
              onDelete={() => deleteList(list.id)}
              members={board.members}
              today={today}
              onOpen={setOpened}
              onChange={load}
            />
          ))}
          <AddForm
            label="List name"
            button="Add list"
            onAdd={async (name) => {
              await api('POST', `/api/boards/${boardId}/lists`, { name });
              await load();
            }}
          />
        </div>
        {/* A copy that follows the pointer. Without it, a card cannot leave its list on the screen. */}
        <DragOverlay dropAnimation={null}>
          {dragged && (
            <div className={`${styles.card} ${styles.overlay}`}>
              <CardFace card={dragged} members={board.members} today={today} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {opened && (
        <CardDialog
          card={opened}
          members={board.members}
          listName={board.lists.find((list) => list.id === opened.listId)?.name}
          onChanged={reload}
          onClose={() => setOpened(undefined)}
        />
      )}
    </main>
  );
}
