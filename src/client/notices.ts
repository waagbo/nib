import { useSyncExternalStore } from "react";

export interface Notice { id: number; kind: "error" | "unsent"; text: string }

let notices: Notice[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function set(next: Notice[]) {
  notices = next;
  listeners.forEach((listener) => listener());
}

export function notify(text: string, kind: Notice["kind"] = "error") {
  set([...notices.filter((n) => n.text !== text), { id: nextId++, kind, text }]);
}
export const dismiss = (id: number) => set(notices.filter((n) => n.id !== id));
/** Unsent text stays until the user dismisses it, unless `all`. */
export const clearNotices = (all = false) => set(all ? [] : notices.filter((n) => n.kind === "unsent"));

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useNotices = () => useSyncExternalStore(subscribe, () => notices);
