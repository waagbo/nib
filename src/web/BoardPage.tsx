import { closestCorners, DndContext, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent, type DragOverEvent } from '@dnd-kit/core';
import { useEffect, useState } from 'react';
import type { FullBoard } from '../shared/types';
import { api } from './api';
import { InlineForm } from './InlineForm';
import { ListColumn } from './ListColumn';
import { moveCard, type Lists } from './moveCard';

export function BoardPage({ boardId }: { boardId: number }) {
  const [board, setBoard] = useState<FullBoard>();
  // The lists as they look while a card is being dragged.
  const [preview, setPreview] = useState<Lists | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  const reload = async () => setBoard(await api<FullBoard>('GET', `/boards/${boardId}`));

  useEffect(() => {
    void reload();
  }, [boardId]);

  if (!board) return <p className="loading">Loading…</p>;
  const lists = preview ?? board.lists;

  /** Where the thing under the pointer would put a card: a list, or the place of one of its cards. */
  function target(overId: string | number, current: Lists) {
    const list = current.find((list) => `list-${list.id}` === overId) ?? current.find((list) => list.cards.some((card) => card.id === overId));
    if (!list) return;
    const at = list.cards.findIndex((card) => card.id === overId);
    return { list, position: at < 0 ? list.cards.length : at };
  }

  function dragOver({ active, over }: DragOverEvent) {
    const to = over && target(over.id, lists);
    // Within a list the sortable shows the gap by itself.
    if (to && !to.list.cards.some((card) => card.id === active.id)) setPreview(moveCard(lists, Number(active.id), to.list.id, to.position));
  }

  async function dragEnd({ active, over }: DragEndEvent) {
    const to = over && target(over.id, lists);
    setPreview(null);
    if (!to) return;
    const cardId = Number(active.id);
    setBoard({ ...board!, lists: moveCard(lists, cardId, to.list.id, to.position) });
    await api('POST', `/cards/${cardId}/move`, { listId: to.list.id, position: to.position });
    await reload();
  }

  return (
    <main className="board">
      <h1>{board.name}</h1>
      {lists.length === 0 && <p>This board has no lists yet. Add one to start.</p>}
      <DndContext sensors={sensors} collisionDetection={closestCorners} onDragOver={dragOver} onDragEnd={dragEnd} onDragCancel={() => setPreview(null)}>
        <div className="lists">
          {lists.map((list) => (
            <ListColumn
              key={list.id}
              list={list}
              onAddCard={async (title) => (await api('POST', `/lists/${list.id}/cards`, { title }), reload())}
            />
          ))}
          <div className="list add">
            <InlineForm label="New list name" button="Add list" onSubmit={async (name) => (await api('POST', `/boards/${boardId}/lists`, { name }), reload())} />
          </div>
        </div>
      </DndContext>
    </main>
  );
}
