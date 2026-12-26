import { useSyncExternalStore } from 'react';
import { confirmLeave } from './unsaved';

const listeners = new Set<() => void>();
let path = location.pathname;
let notice = '';
const changed = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => (listeners.add(listener), () => void listeners.delete(listener));

window.addEventListener('popstate', () => {
  if (location.pathname === path) return;
  // The browser has already gone back: if the user stays, put the address back.
  if (!confirmLeave()) return history.pushState(null, '', path);
  path = location.pathname;
  notice = '';
  changed();
});

function go(next: string, message: string) {
  history.pushState(null, '', next);
  path = next;
  notice = message;
  changed();
}

// Going where you already are leaves nothing behind, so there is nothing to ask.
export const navigate = (next: string) => void (next !== path && confirmLeave() && go(next, ''));
/** Leaves a screen that is no longer there, and says why. */
export const leaveFor = (next: string, message = '') => go(next, message);
export const setNotice = (message: string) => ((notice = message), changed());
/** Says something more, without taking away what has not been read yet. */
export const addNotice = (message: string) => setNotice(notice ? `${notice} ${message}` : message);

export const usePath = () => useSyncExternalStore(subscribe, () => path);
export const useNotice = () => useSyncExternalStore(subscribe, () => notice);
