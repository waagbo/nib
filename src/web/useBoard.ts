import { useEffect, useRef, useState } from 'react';
import type { BoardContents, User } from '../shared/types.js';
import { api, ApiError, report } from './api.js';

export type Update = (board: BoardContents) => BoardContents;

/** The changes of every board that are not yet done with, also of boards no longer shown. */
const unfinished = new Set<Promise<unknown>>();

/** Resolves when no change is waiting to be sent, or after `limitMs` if that comes first. */
export async function changesSent(limitMs: number): Promise<void> {
  const late = new Promise<'late'>((resolve) => setTimeout(resolve, limitMs, 'late'));
  // Looked at again each time, for changes made while waiting.
  while (unfinished.size > 0) {
    if ((await Promise.race([Promise.all(unfinished), late])) === 'late') return;
  }
}

/**
 * A board and the changes to it. Changes are sent one at a time, in the order
 * they were made, and after a failed one the board is loaded afresh. If that
 * fails too, what the server last confirmed is shown, never an unsaved change.
 */
export function useBoard(boardId: number, onSignedOut: () => void) {
  const [board, setBoard] = useState<BoardContents>();
  // Who is signed in, which decides what they may do with the members.
  const [me, setMe] = useState<User>();
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string>();
  const [loadFailed, setLoadFailed] = useState(false);
  const confirmed = useRef<BoardContents>(undefined);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const stale = useRef(false);

  async function load() {
    try {
      const [fresh, user] = await Promise.all([api.get<BoardContents>(`/api/boards/${boardId}`), api.get<User>('/api/me')]);
      setMe(user);
      confirmed.current = fresh;
      // A change made meanwhile would be missing from this copy.
      if (pending.current > 0) return;
      stale.current = false;
      setLoadFailed(false);
      setBoard(fresh);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 404) return setMissing(true);
      report(failure, onSignedOut, setError);
      // A change still waiting will try again after it is sent.
      if (pending.current > 0) return;
      setLoadFailed(true);
      setBoard(confirmed.current);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  /**
   * Shows `optimistic` at once, then sends the change and applies what it returns.
   * Resolves to whether the change was saved.
   */
  function change(send: () => Promise<Update | void>, optimistic?: Update): Promise<boolean> {
    if (optimistic) setBoard((current) => current && optimistic(current));
    setError(undefined);
    setLoadFailed(false);
    pending.current++;

    const result = queue.current.then(async () => {
      let saved = true;
      try {
        const update = await send();
        const apply = update || optimistic;
        if (apply && confirmed.current) confirmed.current = apply(confirmed.current);
        if (update) setBoard((current) => current && update(current));
      } catch (failure) {
        saved = false;
        stale.current = true;
        report(failure, onSignedOut, setError);
      }
      pending.current--;
      if (stale.current && pending.current === 0) await load();
      return saved;
    });
    queue.current = result;
    unfinished.add(result);
    void result.finally(() => unfinished.delete(result));
    return result;
  }

  /** Loads the board again, in turn with any changes. */
  function retry() {
    stale.current = true;
    void change(async () => {});
  }

  return { board, me, missing, error, loadFailed, change, retry };
}
