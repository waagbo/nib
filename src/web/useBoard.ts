import { useEffect, useRef, useState } from 'react';
import type { BoardContents } from '../shared/types.js';
import { api, ApiError } from './api.js';

export type Update = (board: BoardContents) => BoardContents;

/**
 * A board and the changes to it. Changes are sent one at a time, in the order
 * they were made, and after a failed one the board is loaded afresh.
 */
export function useBoard(boardId: number, onSignedOut: () => void) {
  const [board, setBoard] = useState<BoardContents>();
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string>();
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const stale = useRef(false);

  function fail(failure: unknown) {
    if (failure instanceof ApiError && failure.status === 401) onSignedOut();
    else setError(failure instanceof Error ? failure.message : 'something went wrong');
  }

  async function load() {
    try {
      const fresh = await api.get<BoardContents>(`/api/boards/${boardId}`);
      // A change made meanwhile would be missing from this copy.
      if (pending.current > 0) return;
      stale.current = false;
      setBoard(fresh);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 404) setMissing(true);
      else fail(failure);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  /**
   * Shows `now` at once, then sends the change and applies what it returns.
   * Resolves to whether the change was saved.
   */
  function change(send: () => Promise<Update | void>, now?: Update): Promise<boolean> {
    if (now) setBoard((current) => current && now(current));
    setError(undefined);
    pending.current++;

    const result = queue.current.then(async () => {
      let saved = true;
      try {
        const update = await send();
        if (update) setBoard((current) => current && update(current));
      } catch (failure) {
        saved = false;
        stale.current = true;
        fail(failure);
      }
      pending.current--;
      if (stale.current && pending.current === 0) await load();
      return saved;
    });
    queue.current = result;
    return result;
  }

  return { board, missing, error, change };
}
