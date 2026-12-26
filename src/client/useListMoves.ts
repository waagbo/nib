import { useState } from "react";
import { api, type List } from "./api";
import { withListAt } from "./listOrder";

/** Moves Lists, showing each in its new place while that is being saved. */
export function useListMoves(
  lists: List[],
  /** Shows a move that the server has made. */
  onMoved: (list: List) => void,
  /** Loads the Board again. */
  reload: () => Promise<void>,
) {
  const [pending, setPending] = useState<{ listId: number; position: number }>();

  /** Fails with what to tell the User, once the true order is on screen. */
  async function move(listId: number, position: number) {
    setPending({ listId, position });
    let failed = "";
    try {
      onMoved(await api<List>("PATCH", `/lists/${listId}`, { position }));
    } catch (failure) {
      failed = `List not moved: ${(failure as Error).message}`;
    }
    // Others may have moved things too, and after a failure the screen must show the true order.
    await reload().catch((failure) => (failed ||= failure.message));
    setPending(undefined);
    if (failed) throw new Error(failed);
  }

  return {
    lists: pending ? withListAt(lists, pending.listId, pending.position) : lists,
    move,
  };
}
