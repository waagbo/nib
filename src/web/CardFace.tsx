import type { Card, User } from '../shared/api';
import styles from './BoardPage.module.css';

/** What the board shows of a card. `today` is the date on this device. */
export function CardFace({ card, members, today }: { card: Card; members: User[]; today: string }) {
  const assigned = members.find((member) => member.id === card.assigneeId);
  // Two dates of the form `2027-03-01` compare correctly as text.
  const overdue = card.dueDate !== null && card.dueDate < today;
  return (
    <>
      {card.title}
      {card.dueDate && (
        <span className={overdue ? styles.overdue : styles.due}>
          {overdue ? 'Overdue: ' : 'Due '}
          {card.dueDate}
        </span>
      )}
      {assigned && <span className={styles.assigned}>Assigned to {assigned.name}</span>}
    </>
  );
}
