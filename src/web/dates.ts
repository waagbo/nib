import { useEffect, useState } from 'react';

const two = (value: number) => String(value).padStart(2, '0');

/** Today where the viewer is, written as due dates are. */
function today() {
  const now = new Date();
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Today, also on a screen that stays open past midnight. */
export function useToday() {
  const [day, setDay] = useState(today);
  useEffect(() => {
    const timer = setInterval(() => setDay(today()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return day;
}

const format = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/** `2027-03-01` as "1 Mar 2027". */
export const formatDay = (date: string) => format.format(new Date(`${date}T00:00:00Z`));
