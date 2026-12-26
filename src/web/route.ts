/** Which screen is showing is kept in the address, so that reload and Back work. */
import { useSyncExternalStore } from "react";

export const boardHref = (id: number) => `#/boards/${id}`;

function subscribe(changed: () => void) {
  addEventListener("hashchange", changed);
  return () => removeEventListener("hashchange", changed);
}

/** The id of the open board, if one is open. */
export function useOpenBoardId(): string | undefined {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  return /^#\/boards\/(\d+)$/.exec(hash)?.[1];
}
