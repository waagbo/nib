import { useEffect, useState } from 'react';

/** Today in the calendar of the person looking, as `YYYY-MM-DD`. */
export function localToday(now = new Date()) {
  const two = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Keeps up with midnight, for a board that is left open. */
export function useToday() {
  const [today, setToday] = useState(localToday);
  useEffect(() => {
    const timer = setInterval(() => setToday(localToday()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return today;
}

export function formatDate(date: string) {
  const [year, month, day] = date.split('-').map(Number);
  const value = new Date(2000, month - 1, day);
  value.setFullYear(year);
  const options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' };
  if (year !== new Date().getFullYear()) options.year = 'numeric';
  return value.toLocaleDateString(undefined, options);
}
