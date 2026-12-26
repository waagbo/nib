import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardDetail } from "../shared/types.js";
import { api, messageOf, statusOf } from "./api.js";
import { notify } from "./notices.js";
import { redirect } from "./router.js";

export const GONE = "That board is no longer available to you: it was deleted, or you were removed from it.";
export const DELETED = "Someone else deleted that. The board has been reloaded.";

/** The open board, and what keeps it in step with the server. */
export function useBoard(boardId: number, epoch: number) {
  const [board, setBoardState] = useState<BoardDetail>();
  const [loadError, setLoadError] = useState<string | null>(null);
  const latest = useRef(board);
  const request = useRef(0);
  /** While something is being moved, a reload would put it back for a moment. */
  const holds = useRef(0);
  const left = useRef(false);

  const setBoard = useCallback((next: BoardDetail) => {
    latest.current = next;
    setBoardState(next);
  }, []);

  const leave = useCallback((message?: string) => {
    if (left.current) return;
    left.current = true;
    if (message) notify(message);
    redirect("/");
  }, []);

  const reload = useCallback(async (): Promise<"ok" | "gone" | "failed"> => {
    const mine = ++request.current;
    setLoadError(null);
    try {
      const data = await api<BoardDetail>("GET", `/api/boards/${boardId}`);
      if (mine === request.current && holds.current === 0 && !left.current) setBoard(data);
      return "ok";
    } catch (error) {
      if (left.current) return "gone";
      if (statusOf(error) === 404) {
        leave(GONE);
        return "gone";
      }
      setLoadError(messageOf(error));
      if (latest.current && statusOf(error) !== 401) notify(messageOf(error));
      return "failed";
    }
  }, [boardId, leave, setBoard]);

  useEffect(() => {
    left.current = false;
    void reload();
    // Going to another screen ends interest in whatever is still loading.
    return () => { left.current = true; };
  }, [reload, epoch]);

  /** After a failed request: a 404 means someone else removed something. */
  const recover = useCallback(async (error: unknown) => {
    if (statusOf(error) === 404 && (await reload()) === "ok") notify(DELETED);
  }, [reload]);

  return { board, latest, setBoard, reload, recover, leave, loadError, holds };
}

export type BoardState = ReturnType<typeof useBoard>;
