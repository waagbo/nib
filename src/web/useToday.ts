import { useEffect, useState } from 'react';

/** The date on the viewer's calendar, such as `2027-03-01`. */
function today(): string {
  const now = new Date();
  const two = (number: number) => String(number).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** `today`, kept up to date while the page stays open. */
export function useToday(): string {
  const [date, setDate] = useState(today);
  useEffect(() => {
    const timer = setInterval(() => setDate(today()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return date;
}
