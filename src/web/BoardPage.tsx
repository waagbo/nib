import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { useState } from 'react';
import type { Card, User } from '../shared/api';
import { AddForm } from './AddForm';
import { api } from './api';
import { BoardList } from './BoardList';
import { CardDialog } from './CardDialog';
import { CardFace } from './CardFace';
import { Members } from './Members';
import styles from './BoardPage.module.css';
import { collisionDetection, moveForDrop } from './drag';
import { useBoard } from './useBoard';
import { useToday } from './useToday';

export function BoardPage({ boardId, user }: { boardId: number; user: User }) {
  const { board, error, load, reload, move } = useBoard(boardId);
  const today = useToday();
  /** The card as it was when the member opened it. */
  const [opened, setOpened] = useState<Card>();
  // A click is not a drag.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const [draggedId, setDraggedId] = useState<number>();

  if (!board) return error ? <p role="alert">{error}</p> : null;

  const dragged = board.lists.flatMap((list) => list.cards).find((card) => card.id === draggedId);

  function drop(event: DragEndEvent) {
    setDraggedId(undefined);
    const body = moveForDrop(board!, event);
    if (body) move(Number(event.active.id), body);
  }

  return (
    <main>
      <h1>{board.name}</h1>
      {error && <p role="alert">{error}</p>}
      <Members board={board} user={user} onChange={load} />
      <DndContext
        sensors={sensors}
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
