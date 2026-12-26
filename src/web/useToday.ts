import { useSyncExternalStore } from 'react';

const two = (n: number) => String(n).padStart(2, '0');

/** Today where the viewer is, written as a due date is. */
function today() {
  const now = new Date();
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Looks again now and then, and on coming back to the page, which may have been asleep. */
function subscribe(listener: () => void) {
  const timer = setInterval(listener, 30_000);
  document.addEventListener('visibilitychange', listener);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', listener);
  };
}

export const useToday = () => useSyncExternalStore(subscribe, today);
