import { useCallback, useEffect, useRef, useState } from 'react';
import type { FullBoard } from '../shared/types';
import { api, ApiError, messageOf } from './api';

const GONE = 'That board was deleted, or you are no longer a member of it.';
const DELETED = 'That was already deleted by someone else. The board has been reloaded.';

export interface Change {
  request: () => Promise<unknown>;
  /** What the board looks like once the request has gone through. */
  preview?: (board: FullBoard) => FullBoard;
}

export function useBoard(boardId: number, session: number, onGone: (message: string) => void) {
  const [board, setBoard] = useState<FullBoard>();
  const [error, setError] = useState('');
  const queue = useRef(Promise.resolve());
  const pending = useRef(0);
  /** Goes up with every change, so that a load started before it is thrown away. */
  const version = useRef(0);
  const open = useRef(true);

  const load = useCallback(async () => {
    const at = version.current;
    try {
      const loaded = await api<FullBoard>('GET', `/boards/${boardId}`);
      if (open.current && at === version.current) setBoard(loaded);
    } catch (failure) {
      if (!open.current) return;
      if (failure instanceof ApiError && failure.status === 404) onGone(GONE);
      else if (!(failure instanceof ApiError && failure.status === 401)) setError(messageOf(failure));
    }
  }, [boardId, onGone]);

  useEffect(() => {
    open.current = true;
    void load();
    return () => {
      open.current = false;
    };
  }, [load, session]);

  /** Sends changes one at a time, in order. Answers with what went wrong, or null. */
  const change = useCallback(
    ({ request, preview }: Change): Promise<string | null> => {
      version.current++;
      pending.current++;
      if (preview) setBoard((current) => current && preview(current));
      setError('');
      const result = queue.current.then(async () => {
        let problem: string | null = null;
        try {
          await request();
        } catch (failure) {
          const status = failure instanceof ApiError ? failure.status : 0;
          problem = status === 404 ? DELETED : messageOf(failure);
          // An expired login has its own box.
          if (status !== 401) setError(problem);
        }
        if (--pending.current === 0) await load();
        return problem;
      });
      queue.current = result.then(() => {});
      return result;
    },
    [load],
  );

  return { board, error, clearError: () => setError(''), change };
}
