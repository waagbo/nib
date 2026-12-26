/** Which screen is showing is kept in the address, so that reload and Back work. */
import { useSyncExternalStore } from "react";

export const boardHref = (id: number) => `#/boards/${id}`;

function subscribe(changed: () => void) {
  addEventListener("hashchange", changed);
  return () => removeEventListener("hashchange", changed);
}

/** A Card is opened on top of its Board. */
export const cardHref = (boardId: number, cardId: number) => `${boardHref(boardId)}/cards/${cardId}`;

/** The ids of the open board and the open card, as far as they are open. */
export function useOpenIds(): { boardId?: string; cardId?: string } {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const [, boardId, cardId] = /^#\/boards\/(\d+)(?:\/cards\/(\d+))?$/.exec(hash) ?? [];
  return { boardId, cardId };
}
