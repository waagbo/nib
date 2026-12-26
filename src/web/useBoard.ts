import { useCallback, useEffect, useRef, useState } from 'react';
import type { FullBoard, MoveBody, PatchListBody } from '../shared/api';
import { api, ApiError, deleteIfPresent, messageOf } from './api';
import { applyListDeletion, applyListMove, applyMove } from './moves';
import { inOrder } from './queue';

/** The board from the server, and the changes that a member makes to it. */
export function useBoard(boardId: number) {
  const [board, setBoard] = useState<FullBoard>();
  const [error, setError] = useState('');
  const latestLoad = useRef(0);
  const pendingMoves = useRef(0);

  const load = useCallback(async () => {
    const thisLoad = ++latestLoad.current;
    let loaded: FullBoard;
    try {
      loaded = await api<FullBoard>('GET', `/api/boards/${boardId}`);
    } catch (e) {
      // The board is gone, or the user is not a member now. It must not stay on the screen.
      if (e instanceof ApiError && e.status === 404) {
        setBoard(undefined);
        setError(e.message);
      }
      throw e;
    }
    // An old answer, or one from before a move, must not replace a newer state.
    if (thisLoad === latestLoad.current && pendingMoves.current === 0) setBoard(loaded);
  }, [boardId]);

  /** Loads the board, and shows a failure on the page. */
  const reload = useCallback(() => load().catch((e) => setError(messageOf(e))), [load]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Changes the board on the screen. An answer to an earlier load cannot undo this. */
  const show = useCallback((apply: (board: FullBoard) => FullBoard) => {
    latestLoad.current++;
    setBoard((current) => current && apply(current));
  }, []);

  /** Shows a move or a deletion immediately. Then saves it, and loads the board again. */
  function save(apply: (board: FullBoard) => FullBoard, request: () => Promise<unknown>) {
    pendingMoves.current++;
    setError('');
    show(apply);
    // In order, so that the server gets the changes as the member made them.
    void inOrder(async () => {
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
      () => api('PATCH', `/api/lists/${listId}`, { position } satisfies PatchListBody),
    );

  const deleteList = (listId: number) =>
    save(
      (current) => applyListDeletion(current, listId),
      () => deleteIfPresent(`/api/lists/${listId}`),
    );

  return { board, error, load, reload, show, moveCard, moveList, deleteList };
}
