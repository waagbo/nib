import { useEffect, useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");

/** Today by the calendar of the person who looks, as `2027-03-01`. */
export function useToday() {
  const now = () => {
    const date = new Date();
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  };
  const [today, setToday] = useState(now);
  useEffect(() => {
    // The day may change while the page is open.
    const timer = setInterval(() => setToday(now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return today;
}

export function shortDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
