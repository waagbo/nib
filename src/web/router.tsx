import { type ReactNode, useSyncExternalStore } from 'react';

const CHANGED = 'taskboard:navigate';

function subscribe(listener: () => void) {
  addEventListener('popstate', listener);
  addEventListener(CHANGED, listener);
  return () => {
    removeEventListener('popstate', listener);
    removeEventListener(CHANGED, listener);
  };
}

export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname);

export function navigate(path: string) {
  history.pushState(null, '', path);
  dispatchEvent(new Event(CHANGED));
}

export function Link({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a
      href={to}
      onClick={(event) => {
        // Leave the browser its own ways of opening a link elsewhere.
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}
