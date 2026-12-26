import { useEffect, useState } from "react";

let guard: (() => boolean) | null = null;
const listeners = new Set<() => void>();
let current = location.pathname;

/** While `leave` is set, it is asked before anything on screen is thrown away. */
export function setLeaveGuard(leave: (() => boolean) | null) {
  guard = leave;
}

export const mayLeave = () => !guard || guard();

export function navigate(path: string, { force = false } = {}) {
  if (!force && !mayLeave()) return;
  history.pushState(null, "", path);
  current = path;
  listeners.forEach((listener) => listener());
}

window.addEventListener("popstate", () => {
  // The browser has moved already: go forward again when the person stays.
  if (!mayLeave()) return history.pushState(null, "", current);
  current = location.pathname;
  listeners.forEach((listener) => listener());
});

window.addEventListener("beforeunload", (event) => {
  if (guard) event.preventDefault();
});

export function usePath() {
  const [path, setPath] = useState(current);
  useEffect(() => {
    const update = () => setPath(current);
    listeners.add(update);
    update();
    return () => void listeners.delete(update);
  }, []);
  return path;
}
