import { useCallback, useEffect, useRef, useState } from 'react';
import type { FullBoard, MoveBody } from '../shared/api';
import { api, messageOf } from './api';
import { applyMove } from './moves';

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

  /** Shows the move immediately. Then saves it, and loads the board again. */
  function move(cardId: number, body: MoveBody) {
    latestLoad.current++;
    pendingMoves.current++;
    setError('');
    setBoard((current) => current && applyMove(current, cardId, body));
    // One after the other, so that the server gets the moves in the order of the drags.
    queue.current = queue.current.then(async () => {
      try {
        await api('POST', `/api/cards/${cardId}/move`, body);
      } catch (e) {
        setError(messageOf(e));
      }
      pendingMoves.current--;
      await reload();
    });
  }

  return { board, error, load, reload, move };
}
