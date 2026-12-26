import { useState } from "react";
import { api, isNotFound, type Card, type List } from "./api";
import { withCardAt } from "./cardOrder";

interface Move {
  cardId: number;
  listId: number;
  position: number;
}

/** Moves Cards, showing each in its new place while that is being saved. */
export function useCardMoves(
  lists: List[],
  /** Shows a move that the server has made. */
  onMoved: (card: Card) => void,
  /** Loads the Board again. */
  reload: () => Promise<void>,
) {
  // The move being saved. There is only ever one, so that they cannot overtake each other.
  const [pending, setPending] = useState<Move>();
  const [error, setError] = useState("");
  // The Card of the last move, if that failed because something was not found.
  const [unfound, setUnfound] = useState<number>();

  async function move(cardId: number, listId: number, position: number) {
    setError("");
    setUnfound(undefined);
    setPending({ cardId, listId, position });
    let failed = "";
    try {
      onMoved(await api<Card>("POST", `/cards/${cardId}/move`, { listId, position }));
    } catch (failure) {
      failed = `Card not moved: ${(failure as Error).message}`;
      setError(failed);
      if (isNotFound(failure)) setUnfound(cardId);
    }
    // Others may have moved things too, and after a failure the screen must show the true order.
    await reload().catch((failure) => setError(failed || failure.message));
    setPending(undefined);
  }

  return {
    lists: pending ? withCardAt(lists, pending.cardId, pending.listId, pending.position) : lists,
    moving: pending !== undefined,
    move,
    error,
    unfound,
    clearError: () => setError(""),
  };
}
