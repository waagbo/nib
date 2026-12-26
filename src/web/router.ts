import { useEffect, useState } from 'react';

type Guard = () => boolean;

let guard: Guard | null = null;
let current = location.pathname;
const listeners = new Set<(path: string) => void>();

/** While set, leaving the screen asks this first. Returns a function that removes it. */
export function guardLeaving(next: Guard) {
  guard = next;
  return () => {
    if (guard === next) guard = null;
  };
}

function show(path: string) {
  current = path;
  listeners.forEach((listener) => listener(path));
}

/** `force` leaves without asking, for a screen that no longer exists. */
export function navigate(path: string, { force = false } = {}) {
  if (path === current || (!force && guard && !guard())) return;
  history.pushState(null, '', path);
  show(path);
}

// The back and forward buttons.
window.addEventListener('popstate', () => {
  if (guard && !guard()) history.pushState(null, '', current);
  else show(location.pathname);
});

export function usePath() {
  const [path, setPath] = useState(current);
  useEffect(() => {
    listeners.add(setPath);
    setPath(current);
    return () => void listeners.delete(setPath);
  }, []);
  return path;
}
