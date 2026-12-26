import type { Card, User } from './api.ts';
import { memberName } from './memberName.ts';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

/** The date of today on this device, as `YYYY-MM-DD`. */
function today() {
  const now = new Date();
  const pad2 = (part: number) => String(part).padStart(2, '0');
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

/** What the Board shows of a Card. */
export function CardFace({ card, members }: { card: Card; members: User[] }) {
  const assignee = members.find((member) => member.id === card.assigneeId);
  const passed = card.dueDate !== null && card.dueDate < today();
  return (
    <>
      {card.title}
      {card.dueDate && ' '}
      {card.dueDate && (
        <span className={passed ? 'due passed' : 'due'}>
          {passed ? 'Overdue:' : 'Due'} {dateFormat.format(new Date(card.dueDate))}
        </span>
      )}
      {assignee && ' '}
      {assignee && <span className="assignee">Assigned to {memberName(assignee, members)}</span>}
    </>
  );
}
