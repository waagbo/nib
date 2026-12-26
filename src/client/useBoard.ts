import { useCallback, useEffect, useRef, useState } from 'react';
import type { BoardDetail } from '../shared/types';
import { ApiError, messageOf, request } from './api';

export type Mutate = (
  send: () => Promise<unknown>,
  optimistic?: (board: BoardDetail) => BoardDetail,
) => Promise<boolean>;

/**
 * The board on screen. Changes are shown at once where possible, sent to the
 * server one at a time in the order they were made, and then the board is read
 * again so that the screen matches what is stored.
 */
export function useBoard(boardId: number) {
  const [board, setBoard] = useState<BoardDetail>();
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const version = useRef(0);
  const dragging = useRef(false);

  const reload = useCallback(async () => {
    const asked = ++version.current;
    // An answer is stale if something changed here since we asked for it.
    const stale = () => asked !== version.current || pending.current > 0 || dragging.current;
    try {
      const fresh = await request<BoardDetail>('GET', `/boards/${boardId}`);
      if (!stale()) setBoard(fresh);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setMissing(true);
      else if (!stale()) setError(messageOf(err));
    }
  }, [boardId]);

  useEffect(() => {
    void reload();
    // There are no live updates, but coming back to the tab is a good moment to catch up.
    const onFocus = () => void reload();
    addEventListener('focus', onFocus);
    return () => removeEventListener('focus', onFocus);
  }, [reload]);

  const mutate = useCallback<Mutate>(
    (send, optimistic) => {
      version.current++;
      pending.current++;
      setError('');
      if (optimistic) setBoard((current) => current && optimistic(current));
      const result = queue.current.then(async () => {
        try {
          await send();
          return true;
        } catch (err) {
          setError(messageOf(err));
          return false;
        } finally {
          if (--pending.current === 0) await reload();
        }
      });
      queue.current = result;
      return result;
    },
    [reload],
  );

  const setDragging = useCallback((value: boolean) => {
    dragging.current = value;
  }, []);

  return { board, setBoard, error, setError, missing, reload, mutate, setDragging };
}
