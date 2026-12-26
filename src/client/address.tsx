import { useSyncExternalStore, type MouseEvent, type ReactNode } from "react";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

/** The path in the address bar, which says which screen is shown. */
export function usePath() {
  return useSyncExternalStore(subscribe, () => window.location.pathname);
}

/** Whether the User is still at `path`, for moving them on only if they have not moved themselves. */
export const isAt = (path: string) => window.location.pathname === path;

/** The id of the Board whose screen `path` is the address of, if it is one. */
export const boardIdIn = (path: string) => /^\/boards\/(\d+)\/?$/.exec(path)?.[1];

export function navigate(path: string, { replace = false } = {}) {
  window.history[replace ? "replaceState" : "pushState"](null, "", path);
  for (const listener of listeners) listener();
}

export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  function follow(event: MouseEvent) {
    // Clicks meant to open a new tab or window are left to the browser.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  }
  return (
    <a href={to} className={className} onClick={follow}>
      {children}
    </a>
  );
}

/** Moves a User who is still on a Board that is no longer theirs to My boards. */
export function leaveBoardScreen(id: number) {
  // Replaced, so that Back does not return to that Board.
  if (Number(boardIdIn(window.location.pathname)) === id) navigate("/", { replace: true });
}
