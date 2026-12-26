import { useSyncExternalStore } from "react";
import { discardUnsaved, mayDiscard } from "./drafts.js";
import { clearNotices } from "./notices.js";

let path = window.location.pathname;
const listeners = new Set<() => void>();

function show(next: string) {
  path = next;
  listeners.forEach((listener) => listener());
}

/** Goes to a screen without asking; what was typed there is shown as unsent. */
export function redirect(next: string) {
  if (next !== path) window.history.pushState(null, "", next);
  show(next);
}

/** Goes to a screen because the user asked to, after asking about unsaved text. */
export function navigate(next: string) {
  if (next === path || !mayDiscard()) return;
  discardUnsaved();
  clearNotices();
  redirect(next);
}

window.addEventListener("popstate", () => {
  if (mayDiscard()) {
    discardUnsaved();
    clearNotices();
    show(window.location.pathname);
  } else {
    window.history.pushState(null, "", path);
  }
});

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const usePath = () => useSyncExternalStore(subscribe, () => path);
