import { useEffect, useState } from "react";

// Due dates are calendar dates as YYYY-MM-DD, which compare as text.

/** Today where the viewer is, not in UTC. */
function today() {
  const now = new Date();
  const two = (part: number) => String(part).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Today, kept current while the screen stays open past midnight. */
export function useToday() {
  const [date, setDate] = useState(today);
  useEffect(() => {
    const timer = window.setInterval(() => setDate(today()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  return date;
}

/** A due date for reading. Formatted in UTC, as it is parsed, so it can't change day. */
export const formatDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });
