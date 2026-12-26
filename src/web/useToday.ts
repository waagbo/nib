import { useEffect, useState } from 'react';

/** The calendar date on this device, such as `2027-03-01`. */
function today() {
  const now = new Date();
  const two = (value: number) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** The date on this device, which changes also while the page stays open. */
export function useToday() {
  const [date, setDate] = useState(today);
  useEffect(() => {
    // React renders again only when the date is different.
    const timer = setInterval(() => setDate(today()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return date;
}
