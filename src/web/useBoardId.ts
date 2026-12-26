import { useSyncExternalStore } from "react";

// The open Board is kept in the URL, so reloading and the Back button work.
function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function useBoardId() {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash);
  return /^#\/boards\/(\d+)$/.exec(hash)?.[1];
}

export const boardLink = (id: number) => `#/boards/${id}`;
export const MY_BOARDS = "#/";
