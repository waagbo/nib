import { useSyncExternalStore } from 'react';

const CHANGE = 'popstate';

export function navigate(path: string, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState'](null, '', path);
  dispatchEvent(new PopStateEvent(CHANGE));
}

const subscribe = (onChange: () => void) => {
  addEventListener(CHANGE, onChange);
  return () => removeEventListener(CHANGE, onChange);
};

export const usePath = () => useSyncExternalStore(subscribe, () => location.pathname);
