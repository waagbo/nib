import { closestCorners, DndContext, MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent, type DragOverEvent } from '@dnd-kit/core';
import { useState } from 'react';
import type { User } from '../shared/types';
import { api } from './api';
import { CardDialog } from './CardDialog';
import { InlineForm } from './InlineForm';
import { ListColumn } from './ListColumn';
import { LoadState } from './LoadState';
import { Members } from './Members';
import { moveCard, type Lists } from './moveCard';
import { useBoard } from './useBoard';
import { useKeyboardMove } from './useKeyboardMove';

export function BoardPage({ boardId, user }: { boardId: number; user: User }) {
  const actions = useBoard(boardId);
  const { board, error, retry, change, quit, move } = actions;
  // The lists as they look while a card is being dragged.
  const [preview, setPreview] = useState<Lists | null>(null);
  const [dragging, setDragging] = useState(false);
  const [openCard, setOpenCard] = useState<number | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  const keyboard = useKeyboardMove(board?.lists ?? [], move, setOpenCard);

  if (!board) return <LoadState error={error} retry={retry} />;
  const lists = keyboard.held?.lists ?? preview ?? board.lists;
  const owner = board.ownerId === user.id;

  /** Where the thing under the pointer would put a card: a list, or the place of one of its cards. */
  function target(overId: string | number) {
    const list = lists.find((list) => `list-${list.id}` === overId) ?? lists.find((list) => list.cards.some((card) => card.id === overId));
    if (!list) return;
    const at = list.cards.findIndex((card) => card.id === overId);
    return { list, position: at < 0 ? list.cards.length : at };
  }

  function dragOver({ active, over }: DragOverEvent) {
    const to = over && target(over.id);
    // Within a list the sortable shows the gap by itself.
    if (to && !to.list.cards.some((card) => card.id === active.id)) setPreview(moveCard(lists, Number(active.id), to.list.id, to.position));
  }

  function dragEnd({ active, over }: DragEndEvent) {
    const to = over && target(over.id);
    const cardId = Number(active.id);
    endDrag();
    if (!to) return;
    const from = board!.lists.find((list) => list.cards.some((card) => card.id === cardId));
    if (from && (from.id !== to.list.id || from.cards.findIndex((card) => card.id === cardId) !== to.position)) {
      move(cardId, to.list.id, to.position);
    }
  }

  const endDrag = () => (setDragging(false), setPreview(null));

  async function deleteBoard() {
    if (!window.confirm(`Delete the board “${board!.name}” with all its lists and cards?`)) return;
    await quit(() => api('DELETE', `/boards/${boardId}`));
  }

  return (
    <main className="board">
      <div className="heading">
        {renaming ? (
          <InlineForm
            label="Board name"
            button="Save name"
            initial={board.name}
            onCancel={() => setRenaming(false)}
            onSubmit={(name) => change(() => api('PATCH', `/boards/${boardId}`, { name }))}
          />
        ) : (
          <>
            <h1>{board.name}</h1>
            <button onClick={() => setRenaming(true)}>Rename board</button>
          </>
        )}
        <button aria-expanded={showMembers} onClick={() => setShowMembers(!showMembers)}>
          Members
        </button>
        {owner && (
          <button className="danger" onClick={deleteBoard}>
            Delete board
          </button>
        )}
      </div>
      {/* Only hidden when closed, so that what was typed to invite someone stays. */}
      <Members hidden={!showMembers} board={board} user={user} actions={actions} />
      {error && <p role="alert">{error}</p>}
      {lists.length === 0 && <p>This board has no lists yet. Add one to start.</p>}
      <p className="hidden" aria-live="polite">{keyboard.said}</p>
      <p className="hidden" id="card-help">Press Enter to open the card, or Space to move it.</p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={() => (keyboard.drop(), setDragging(true))}
        onDragOver={dragOver}
        onDragEnd={dragEnd}
        onDragCancel={endDrag}
      >
        <div className={dragging ? 'lists dragging-card' : 'lists'}>
          {lists.map((list, index) => (
            <ListColumn
              key={list.id}
              list={list}
              first={index === 0}
              last={index === lists.length - 1}
              members={board.members}
              actions={actions}
              held={keyboard.held?.cardId}
              onOpen={setOpenCard}
              onKeyDown={keyboard.onKeyDown}
            />
          ))}
          <div className="list add">
            <InlineForm label="New list name" button="Add list" onSubmit={(name) => change(() => api('POST', `/boards/${boardId}/lists`, { name }))} />
          </div>
        </div>
      </DndContext>
      {openCard !== null && <CardDialog key={openCard} cardId={openCard} board={board} actions={actions} onClose={() => setOpenCard(null)} />}
    </main>
  );
}
