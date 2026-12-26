import { useCallback, useEffect, useRef, useState } from 'react';
import type { BoardDetail } from '../shared/types';
import { api, ApiError, messageOf } from './api';

export type Change = (request: () => Promise<unknown>, preview?: (board: BoardDetail) => BoardDetail) => Promise<boolean>;

export function useBoard(boardId: number) {
  const [board, setBoard] = useState<BoardDetail>();
  const [gone, setGone] = useState(false);
  const [error, setError] = useState('');
  const queue = useRef(Promise.resolve());
  const waiting = useRef(0);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const read = ++latest.current;
    try {
      const fresh = await api<BoardDetail>('GET', `/boards/${boardId}`);
      // An older answer, or one that lacks a change still on its way, would undo what is shown.
      if (read === latest.current && waiting.current === 0) setBoard(fresh);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 404) setGone(true);
      else setError(messageOf(failure));
    }
  }, [boardId]);

  useEffect(() => void reload(), [reload]);

  /** Shows the preview at once, sends changes one at a time, then reads the board again. */
  const change: Change = useCallback(
    (request, preview) => {
      if (preview) setBoard((current) => current && preview(current));
      setError('');
      waiting.current++;
      const result = queue.current.then(async () => {
        try {
          await request();
          return true;
        } catch (failure) {
          setError(messageOf(failure));
          return false;
        } finally {
          if (--waiting.current === 0) await reload();
        }
      });
      queue.current = result.then(() => {});
      return result;
    },
    [reload],
  );

  return { board, gone, error, change, dismissError: () => setError('') };
}
