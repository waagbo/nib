import { useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';

const changed = 'popstate';

function subscribe(onChange: () => void) {
  window.addEventListener(changed, onChange);
  return () => window.removeEventListener(changed, onChange);
}

export const usePath = () => useSyncExternalStore(subscribe, () => window.location.pathname);

export function Link({ to, children }: { to: string; children: ReactNode }) {
  function follow(event: MouseEvent) {
    // Leave "open in a new tab" to the browser.
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    window.history.pushState(null, '', to);
    window.dispatchEvent(new PopStateEvent(changed));
  }
  return (
    <a href={to} onClick={follow}>
      {children}
    </a>
  );
}
