import { useCallback, useEffect, useRef, useState } from 'react';
import type { BoardDetails, Card, List } from '../../shared/api';
import { api, message, RequestError } from '../api';

/**
 * The board on screen and the changes made to it. Changes show at once or as soon as the server
 * answers; when one fails, the board is loaded again so the screen shows what is really there.
 */
export function useBoard(boardId: string) {
  const [board, setBoard] = useState<BoardDetails>();
  const [error, setError] = useState('');
  const moves = useRef(Promise.resolve());

  const load = useCallback(async () => {
    try {
      setBoard(await api<BoardDetails>('GET', `/api/boards/${boardId}`));
    } catch (failure) {
      setBoard(undefined);
      setError(message(failure));
    }
  }, [boardId]);

  useEffect(() => void load(), [load]);

  async function change<T>(request: () => Promise<T>, apply: (board: BoardDetails, answer: T) => BoardDetails) {
    try {
      const answer = await request();
      setBoard((current) => current && apply(current, answer));
    } catch (failure) {
      // Gone meanwhile: show the board as it is now.
      if (failure instanceof RequestError && failure.status === 404) await load();
      throw failure;
    }
  }

  return {
    board,
    error,

    addList: (name: string) =>
      change(
        () => api<List>('POST', `/api/boards/${boardId}/lists`, { name }),
        (current, list) => ({ ...current, lists: [...current.lists, { ...list, cards: [] }] }),
      ),

    addCard: (listId: string, title: string) =>
      change(
        () => api<Card>('POST', `/api/lists/${listId}/cards`, { title }),
        (current, card) => ({
          ...current,
          lists: current.lists.map((list) => (list.id === listId ? { ...list, cards: [...list.cards, card] } : list)),
        }),
      ),

    /** Shows the card in its new place at once, then tells the server. */
    moveCard(cardId: string, listId: string, position: number) {
      setError('');
      setBoard((current) => current && withCardAt(current, cardId, listId, position));
      // One at a time, so that the server gets the moves in the order they were made.
      moves.current = moves.current.then(async () => {
        try {
          await api('POST', `/api/cards/${cardId}/move`, { listId, position });
        } catch (failure) {
          setError(`The card was not moved: ${message(failure)}`);
          await load();
        }
      });
    },
  };
}

function withCardAt(board: BoardDetails, cardId: string, listId: string, position: number): BoardDetails {
  const card = board.lists.flatMap((list) => list.cards).find((c) => c.id === cardId);
  if (!card) return board;
  return {
    ...board,
    lists: board.lists.map((list) => {
      const cards = list.cards.filter((c) => c.id !== cardId);
      if (list.id === listId) cards.splice(position, 0, { ...card, listId });
      return { ...list, cards: cards.map((c, index) => ({ ...c, position: index })) };
    }),
  };
}
