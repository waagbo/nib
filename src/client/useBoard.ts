import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardContents } from "../shared/types";
import { api, ApiError, messageOf } from "./api";
import { navigate, setLeaveGuard } from "./nav";

export type Change = (
  request: () => Promise<unknown>,
  /** What the board will look like, shown before the server has answered. */
  preview?: (board: BoardContents) => BoardContents,
) => Promise<boolean>;

/**
 * One board and the way to change it. Changes are sent one after another, and the board is read again when the last
 * one is answered, whether or not it worked.
 */
export function useBoard(
  id: number,
  refresh: number,
  notify: (message: string) => void,
  /** For the message that has to outlast this screen. */
  notifyApp: (message: string) => void,
) {
  const [board, setBoard] = useState<BoardContents>();
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  const reads = useRef(0);
  const open = useRef(true);
  // The newest `notify`, without reading the board again each time it changes.
  const tell = useRef(notify);
  tell.current = notify;

  const reload = useCallback(async () => {
    const read = ++reads.current;
    try {
      const fresh = await api<BoardContents>("GET", `/api/boards/${id}`);
      // An answer that a later read or change has overtaken is out of date.
      if (open.current && read === reads.current && pending.current === 0) setBoard(fresh);
    } catch (error) {
      if (!open.current || read !== reads.current) return;
      if (error instanceof ApiError && error.status === 404) {
        setLeaveGuard(null);
        notifyApp("That board is not available any more.");
        navigate("/", { force: true });
      } else if (!(error instanceof ApiError && error.status === 401)) {
        tell.current(messageOf(error));
      }
    }
  }, [id, notifyApp]);

  useEffect(() => {
    open.current = true;
    void reload();
    return () => void (open.current = false);
  }, [reload, refresh]);

  const change: Change = useCallback(
    (request, preview) => {
      pending.current++;
      if (preview) setBoard((current) => current && preview(current));
      const done = queue.current.then(async () => {
        let worked = true;
        try {
          await request();
        } catch (error) {
          worked = false;
          const gone = error instanceof ApiError && error.status === 404;
          if (open.current) tell.current(gone ? "That was already deleted. The board was reloaded." : messageOf(error));
        }
        if (--pending.current === 0 && open.current) await reload();
        return worked;
      });
      queue.current = done;
      return done;
    },
    [reload],
  );

  return { board, change };
}
