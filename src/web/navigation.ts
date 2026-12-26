import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** The address of the screen that is shown. */
let shownPath = location.pathname;
let mayGoBack: (() => boolean) | undefined;

export function navigate(path: string, { replace = false } = {}) {
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  shownPath = location.pathname;
  notify();
}

/** While set, `ask` is asked before the back or forward button leaves the screen. Returns the way to unset it. */
export function guardBack(ask: () => boolean) {
  mayGoBack = ask;
  return () => {
    if (mayGoBack === ask) mayGoBack = undefined;
  };
}

addEventListener('popstate', () => {
  // The browser has changed the address already; a refusal puts it back.
  if (mayGoBack && !mayGoBack()) history.pushState(null, '', shownPath);
  else shownPath = location.pathname;
  notify();
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname);
