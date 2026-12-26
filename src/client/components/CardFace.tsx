import type { Card, User } from '../../shared/types';
import { formatDate, today } from '../dates';
import { Avatar } from './common';

export function CardFace({ card, members }: { card: Card; members: User[] }) {
  const assignee = members.find((member) => member.id === card.assigneeId);
  const overdue = card.dueDate !== null && card.dueDate < today();
  return (
    <>
      <span className="card-title">{card.title}</span>
      {(card.dueDate || assignee) && (
        <span className="card-meta">
          {card.dueDate && (
            <span className={overdue ? 'due overdue' : 'due'}>
              {overdue ? 'Overdue · ' : 'Due '}
              {formatDate(card.dueDate)}
            </span>
          )}
          {assignee && (
            <span className="assignee">
              <Avatar user={assignee} />
              <span>{assignee.name}</span>
            </span>
          )}
        </span>
      )}
    </>
  );
}
