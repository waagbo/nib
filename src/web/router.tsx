import { useSyncExternalStore, type ReactNode } from "react";

function subscribe(listener: () => void) {
  window.addEventListener("popstate", listener);
  return () => window.removeEventListener("popstate", listener);
}

export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname);

export function navigate(path: string) {
  history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

// Links are handled here and not by React: for 50 ms after a drag, dnd-kit stops
// clicks on their way to React, and the browser would load the whole page anew,
// losing what is held in memory. A listener on the document still hears them.
document.addEventListener(
  "click",
  (event) => {
    const link = (event.target as Element).closest("a[data-in-app]");
    // Leave "open in a new tab" to the browser.
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    navigate(link.getAttribute("href")!);
  },
  true,
);

export function Link({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a href={to} data-in-app>
      {children}
    </a>
  );
}
