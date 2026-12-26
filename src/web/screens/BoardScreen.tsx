import { move } from '@dnd-kit/helpers';
import { DragDropProvider } from '@dnd-kit/react';
import { useRef, useState } from 'react';
import type { BoardDetails } from '../../shared/api';
import { AddForm } from '../AddForm';
import { BoardList } from './BoardList';
import styles from './BoardScreen.module.css';
import { useBoard } from './useBoard';

/** The card ids of each list, in order: the shape drag and drop works on. */
type Order = Record<string, string[]>;

const orderOf = (board: BoardDetails): Order =>
  Object.fromEntries(board.lists.map((list) => [list.id, list.cards.map((card) => card.id)]));

export function BoardScreen({ boardId }: { boardId: string }) {
  const { board, error, addList, addCard, moveCard } = useBoard(boardId);
  /** The order while a card is being dragged; the board's own order otherwise. */
  const [dragged, setDragged] = useState<Order | null>(null);
  const draggedRef = useRef<Order | null>(null);

  function show(order: Order | null) {
    draggedRef.current = order;
    setDragged(order);
  }

  if (!board) return error ? <p role="alert">{error}</p> : null;

  const order = dragged ?? orderOf(board);
  const cards = new Map(board.lists.flatMap((list) => list.cards).map((card) => [card.id, card]));

  return (
    <div className={styles.screen}>
      <h1 className={styles.name}>{board.name}</h1>
      {error && <p role="alert">{error}</p>}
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
