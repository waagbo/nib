import type { Card, User } from '../shared/types.js';
import styles from './BoardScreen.module.css';

const shortDate = new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short', year: 'numeric' });

/** What a card shows on the board. */
export function CardFace({ card, assignee, today }: { card: Card; assignee: User | undefined; today: string }) {
  const overdue = card.dueDate !== null && card.dueDate < today;
  return (
    <>
      {card.title}
      {(card.dueDate || assignee) && (
        <div className={styles.meta}>
          {card.dueDate && (
            <span className={overdue ? `${styles.due} ${styles.overdue}` : styles.due}>
              {overdue && 'Overdue · '}
              {/* A time without a zone is the viewer's own. */}
              {shortDate.format(new Date(`${card.dueDate}T00:00:00`))}
            </span>
          )}
          {assignee && (
            <span className={styles.assignee} title={assignee.email}>
              {assignee.name}
            </span>
          )}
        </div>
      )}
    </>
  );
}
