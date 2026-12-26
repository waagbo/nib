import { useEffect, useState } from "react";

/** Today by the viewer's own calendar, as `YYYY-MM-DD`. */
function today() {
  const now = new Date();
  const two = (part: number) => String(part).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** Today, kept up to date on a screen that stays open past midnight. */
export function useToday() {
  const [date, setDate] = useState(today);
  useEffect(() => {
    const check = () => setDate(today());
    const timer = window.setInterval(check, 60_000);
    // Timers are held back in a tab that is not in view.
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, []);
  return date;
}

const format = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** A Due date written for reading. It is read and written as UTC, so that it names the same day everywhere. */
export const formatDueDate = (dueDate: string) => format.format(new Date(`${dueDate}T00:00:00Z`));
