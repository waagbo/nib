import type { Card, User } from "./api";
import { formatDueDate } from "./dueDate";
import { memberName } from "./memberName";

interface Props {
  card: Card;
  /** The Board's Members, to name the Card's Assignee. */
  members: User[];
  today: string;
}

export const isOverdue = (card: Card, today: string) => card.dueDate !== null && card.dueDate < today;

export const cardClass = (card: Card, today: string) => (isOverdue(card, today) ? "card overdue" : "card");

/** What a Card shows on the Board. */
export function CardFace({ card, members, today }: Props) {
  const assignee = members.find((member) => member.id === card.assigneeId);
  return (
    <>
      <span>{card.title}</span>
      {card.dueDate && (
        <span className="due">
          {isOverdue(card, today) ? "Overdue: " : "Due "}
          {formatDueDate(card.dueDate)}
        </span>
      )}
      {assignee && <span className="assignee">{memberName(assignee, members)}</span>}
    </>
  );
}
