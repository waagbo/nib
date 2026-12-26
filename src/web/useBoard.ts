import { useCallback, useEffect, useRef, useState } from "react";
import type { FullBoard } from "../shared/types";
import { api, ApiError, message } from "./api";

export type Change = (request: () => Promise<unknown>, preview?: (board: FullBoard) => FullBoard) => Promise<boolean>;

/**
 * The board on screen. Changes are sent one at a time, in the order they were made, and the
 * board is read again once the last of them is done, so the screen ends up as the server has it.
 */
export function useBoard(boardId: number) {
  const [board, setBoard] = useState<FullBoard>();
  const [error, setError] = useState("");
  const [gone, setGone] = useState(false);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);

  const reload = useCallback(async () => {
    try {
      const fresh = await api<FullBoard>("GET", `/boards/${boardId}`);
      // A change made while this was loading is not in it; its own reload follows.
      if (!pending.current) setBoard(fresh);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setGone(true);
      else setError(message(err));
    }
  }, [boardId]);

  useEffect(() => void reload(), [reload]);

  const change: Change = useCallback(
    (request, preview) => {
      pending.current++;
      setError("");
      if (preview) setBoard((current) => current && preview(current));
      const done = queue.current.then(async () => {
        let ok = true;
        try {
          await request();
        } catch (err) {
          ok = false;
          setError(message(err));
        }
        if (--pending.current === 0) await reload();
        return ok;
      });
      queue.current = done;
      return done;
    },
    [reload],
  );

  return { board, gone, error, clearError: () => setError(""), change };
}
