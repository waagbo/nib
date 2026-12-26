import { DndContext, DragOverlay, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { useState } from 'react';
import { AddForm } from './AddForm';
import { api } from './api';
import { BoardList } from './BoardList';
import styles from './BoardPage.module.css';
import { collisionDetection, moveForDrop } from './drag';
import { useBoard } from './useBoard';

export function BoardPage({ boardId }: { boardId: number }) {
  const { board, error, load, move } = useBoard(boardId);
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
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        onDragStart={({ active }) => setDraggedId(Number(active.id))}
        onDragCancel={() => setDraggedId(undefined)}
        onDragEnd={drop}
      >
        <div className={styles.lists}>
          {board.lists.map((list) => (
            <BoardList key={list.id} list={list} onChange={load} />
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
          {dragged && <div className={`${styles.card} ${styles.overlay}`}>{dragged.title}</div>}
        </DragOverlay>
      </DndContext>
    </main>
  );
}
