import type { Card, User } from "../shared/types.js";

export function CardFace({ card, members, today }: { card: Card; members: User[]; today: string }) {
  const assignee = members.find((member) => member.id === card.assigneeId);
  const overdue = card.dueDate !== null && card.dueDate < today;
  return (
    <>
      <span data-testid="card-title">{card.title}</span>
      {card.dueDate && (
        <span className={overdue ? "overdue" : "due"}>
          Due {formatDate(card.dueDate)}{overdue && <> · <strong>Overdue</strong></>}
        </span>
      )}
      {assignee && <span className="assignee">{assignee.name}</span>}
    </>
  );
}

function formatDate(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(2000, month - 1, day);
  value.setFullYear(year);
  return value.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

/** Today by the viewer's own calendar, as YYYY-MM-DD. */
export function localToday() {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
