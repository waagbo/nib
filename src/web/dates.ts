import { useEffect, useState } from "react";

// Due dates are calendar dates as YYYY-MM-DD, which compare as text.

/** Today where the viewer is, not in UTC. */
function today() {
  const now = new Date();
  const twoDigits = (part: number) => String(part).padStart(2, "0");
  return `${now.getFullYear()}-${twoDigits(now.getMonth() + 1)}-${twoDigits(now.getDate())}`;
}

/** Today, kept current while the screen stays open past midnight. */
export function useToday() {
  const [date, setDate] = useState(today);
  useEffect(() => {
    const update = () => setDate(today());
    const timer = window.setInterval(update, 60_000);
    // Timers are held back in hidden tabs and sleeping devices, so look again on return.
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return date;
}

/** A due date for reading. Formatted in UTC, as it is parsed, so it can't change day. */
export const formatDate = (date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { dateStyle: "medium", timeZone: "UTC" });
