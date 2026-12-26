import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardDetail } from "../shared/types.js";
import { api, ApiError, message } from "./api.js";

/**
 * The board as the server has it. Changes are sent one at a time, in order, and
 * the board is read again when the last one is done.
 */
export function useBoard(boardId: number) {
  const [board, setBoard] = useState<BoardDetail>();
  const [error, setError] = useState("");
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const waiting = useRef(0);

  const reload = useCallback(async () => {
    try {
      const fresh = await api<BoardDetail>("GET", `/boards/${boardId}`);
      // A newer change is on its way, and will read the board itself.
      if (!waiting.current) setBoard(fresh);
    } catch (e) {
      // Gone, or no longer ours. After other failures, keep showing what we have.
      if (e instanceof ApiError && e.status === 404) setBoard(undefined);
      setError(message(e));
    }
  }, [boardId]);

  useEffect(() => void reload(), [reload]);

  /** `shown` draws the change at once, before the server has answered. */
  const change = useCallback(
    (send: () => Promise<unknown>, shown?: (board: BoardDetail) => BoardDetail): Promise<boolean> => {
      if (shown) setBoard((current) => current && shown(current));
      setError("");
      waiting.current++;
      const result = queue.current.then(async () => {
        let done = true;
        try {
          await send();
        } catch (e) {
          done = false;
          setError(message(e));
        }
        waiting.current--;
        if (!waiting.current) await reload();
        return done;
      });
      queue.current = result;
      return result;
    },
    [reload],
  );

  return { board, error, change };
}
