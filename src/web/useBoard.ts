import { useCallback, useEffect, useRef, useState } from 'react';
import type { FullBoard, MoveBody } from '../shared/api';
import { api, messageOf } from './api';
import { applyListMove, applyMove } from './moves';

/** The board from the server, and the changes that a member makes to it. */
export function useBoard(boardId: number) {
  const [board, setBoard] = useState<FullBoard>();
  const [error, setError] = useState('');
  const latestLoad = useRef(0);
  const pendingMoves = useRef(0);
  const queue = useRef(Promise.resolve());

  const load = useCallback(async () => {
    const thisLoad = ++latestLoad.current;
    const loaded = await api<FullBoard>('GET', `/api/boards/${boardId}`);
    // An old answer, or one from before a move, must not replace a newer state.
    if (thisLoad === latestLoad.current && pendingMoves.current === 0) setBoard(loaded);
  }, [boardId]);

  /** Loads the board, and shows a failure on the page. */
  const reload = useCallback(() => load().catch((e) => setError(messageOf(e))), [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Shows a move immediately. Then saves it, and loads the board again. */
  function save(apply: (board: FullBoard) => FullBoard, request: () => Promise<unknown>) {
    latestLoad.current++;
    pendingMoves.current++;
    setError('');
    setBoard((current) => current && apply(current));
    // One after the other, so that the server gets the moves in the order of the drags.
    queue.current = queue.current.then(async () => {
      try {
        await request();
      } catch (e) {
        setError(messageOf(e));
      }
      pendingMoves.current--;
      await reload();
    });
  }

  const moveCard = (cardId: number, body: MoveBody) =>
    save(
      (current) => applyMove(current, cardId, body),
      () => api('POST', `/api/cards/${cardId}/move`, body),
    );

  const moveList = (listId: number, position: number) =>
    save(
      (current) => applyListMove(current, listId, position),
      () => api('PATCH', `/api/lists/${listId}`, { position }),
    );

  return { board, error, load, reload, moveCard, moveList };
}
