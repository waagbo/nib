import { useSyncExternalStore } from 'react';

const two = (value: number) => String(value).padStart(2, '0');

/** The viewer's calendar day, written as due dates are. */
function today() {
  const now = new Date();
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Tells when the day may have changed: at midnight, and when a sleeping tab is looked at again. */
function subscribe(listener: () => void) {
  let timer: number;
  const wait = () => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    timer = window.setTimeout(() => {
      listener();
      wait();
    }, midnight.getTime() - now.getTime());
  };
  wait();
  document.addEventListener('visibilitychange', listener);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', listener);
  };
}

export const useToday = () => useSyncExternalStore(subscribe, today);

const format = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** A due date as it is read, such as "1 Mar 2027". */
export const showDate = (date: string) => format.format(new Date(date));
