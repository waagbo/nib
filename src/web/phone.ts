import { useSyncExternalStore } from 'react';

/** The same width as in `style.css`. */
const narrow = window.matchMedia('(max-width: 600px)');

const subscribe = (changed: () => void) => {
  narrow.addEventListener('change', changed);
  return () => narrow.removeEventListener('change', changed);
};

export const useOnPhone = () => useSyncExternalStore(subscribe, () => narrow.matches);
