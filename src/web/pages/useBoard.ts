import { useCallback, useEffect, useRef, useState } from 'react';
import type { BoardDetail } from '../../shared/types';
import { api, ApiError, message } from '../api';
import { notify } from '../notice';
import { navigate } from '../router';

export type Outcome = 'done' | 'gone' | 'failed';

export function useBoard(boardId: number, expired: boolean) {
  const [board, setBoard] = useState<BoardDetail>();
  const [failed, setFailed] = useState(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const latest = useRef(0);

  const leave = useCallback((text: string) => {
    notify(text);
    navigate('/', { force: true });
  }, []);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    try {
      const next = await api<BoardDetail>('GET', `/boards/${boardId}`);
      // An older answer must not replace a newer one.
      if (request === latest.current) {
        setBoard(next);
        setFailed(false);
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        leave('That board has been deleted, or you no longer have access to it.');
      } else {
        notify(message(error));
        setFailed(true);
      }
    }
  }, [boardId, leave]);

  // Again once an expired login is renewed.
  useEffect(() => {
    if (!expired) void reload();
  }, [expired, reload]);

  /**
   * Makes a change and then shows the board as the server has it. Changes are
   * sent one at a time, so they arrive in the order they were made.
   */
  const change = useCallback(
    (send: () => Promise<unknown>): Promise<Outcome> => {
      const run = async (): Promise<Outcome> => {
        let outcome: Outcome = 'done';
        try {
          await send();
        } catch (error) {
          const gone = error instanceof ApiError && error.status === 404;
          outcome = gone ? 'gone' : 'failed';
          // An expired login has its own dialog.
          if (!(error instanceof ApiError && error.status === 401)) {
            notify(gone ? 'That was already deleted by someone else.' : message(error));
          }
        }
        // The change may have taken us off this board.
        if (location.pathname === `/boards/${boardId}`) await reload();
        return outcome;
      };
      const result = queue.current.then(run);
      queue.current = result;
      return result;
    },
    [boardId, reload],
  );

  return { board, setBoard, change, leave, failed, reload };
}
