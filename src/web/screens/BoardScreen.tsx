import { move } from '@dnd-kit/helpers';
import { DragDropProvider } from '@dnd-kit/react';
import { useRef, useState } from 'react';
import type { BoardDetails } from '../../shared/api';
import { AddForm } from '../AddForm';
import { navigate } from '../router';
import { BoardList } from './BoardList';
import { Members } from './Members';
import styles from './BoardScreen.module.css';
import { useBoard } from './useBoard';

/** The card ids of each list, in order: the shape drag and drop works on. */
type Order = Record<string, string[]>;

const orderOf = (board: BoardDetails): Order =>
  Object.fromEntries(board.lists.map((list) => [list.id, list.cards.map((card) => card.id)]));

export function BoardScreen({ boardId, userId }: { boardId: string; userId: string }) {
  const { board, error, loadError, retry, addList, addCard, moveCard, invite, removeMember } = useBoard(boardId);
  /** The order while a card is being dragged; the board's own order otherwise. */
  const [dragged, setDragged] = useState<Order | null>(null);
  const draggedRef = useRef<Order | null>(null);

  function show(order: Order | null) {
    draggedRef.current = order;
    setDragged(order);
  }

  if (!board) {
    if (error) return <p role="alert">{error}</p>;
    return loadError ? <LoadError text={loadError} onRetry={retry} /> : null;
  }

  async function leave() {
    await removeMember(userId);
    // Unless they have gone elsewhere meanwhile.
    if (window.location.pathname === `/boards/${boardId}`) navigate('/');
  }

  const order = dragged ?? orderOf(board);
  const cards = new Map(board.lists.flatMap((list) => list.cards).map((card) => [card.id, card]));

  return (
    <div className={styles.screen}>
      <h1 className={styles.name}>{board.name}</h1>
      {error && <p role="alert">{error}</p>}
      {loadError && <LoadError text={`Could not load the board: ${loadError}`} onRetry={retry} />}
      <Members
        members={board.members}
        ownerId={board.ownerId}
        userId={userId}
        onInvite={invite}
        onRemove={removeMember}
        onLeave={leave}
      />
      <DragDropProvider
        onDragStart={() => show(orderOf(board))}
        onDragOver={(event) => {
          if (draggedRef.current) show(move(draggedRef.current, event));
        }}
        onDragEnd={(event) => {
          const { source, canceled } = event.operation;
          const current = draggedRef.current;
          show(null);
          if (canceled || !source || !current) return;
          const cardId = String(source.id);
          const final = move(current, event);
          for (const [listId, ids] of Object.entries(final)) {
            const position = ids.indexOf(cardId);
            if (position < 0) continue;
            const card = cards.get(cardId);
            if (card && (card.listId !== listId || card.position !== position)) moveCard(cardId, listId, position);
          }
        }}
      >
        <div className={styles.lists} data-testid="lists">
          {board.lists.map((list) => (
            <BoardList
              key={list.id}
              list={list}
              cards={(order[list.id] ?? []).flatMap((id) => cards.get(id) ?? [])}
              onAddCard={(title) => addCard(list.id, title)}
            />
          ))}
          <div className={styles.addList}>
            <AddForm label="New list name" button="Add list" onAdd={addList} />
          </div>
        </div>
      </DragDropProvider>
    </div>
  );
}

function LoadError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className={styles.loadError}>
      <p role="alert">{text}</p>
      <button onClick={onRetry}>Try again</button>
    </div>
  );
}
