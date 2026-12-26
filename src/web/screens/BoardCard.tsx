import { useSortable } from '@dnd-kit/react/sortable';
import type { Card } from '../../shared/api';
import { cardCollision } from './cardCollision';
import styles from './BoardScreen.module.css';

interface Props {
  card: Card;
  listId: string;
  index: number;
  /** The name of who has the card, if anyone. */
  assignee?: string;
  today: string;
  onOpen: () => void;
}

/** A due date for reading. It names a day, not a moment, so no time zone may shift it. */
const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

export function BoardCard({ card, listId, index, assignee, today, onOpen }: Props) {
  const { ref, isDragSource } = useSortable({
    id: card.id,
    index,
    group: listId,
    type: 'card',
    accept: 'card',
    collisionDetector: cardCollision,
  });
  const overdue = card.dueDate !== null && card.dueDate < today;

  return (
    <div
      ref={ref}
      className={styles.card}
      data-testid="card"
      data-dragging={isDragSource || undefined}
      // A drag ends without a click here, so this is a tap or a click only.
      onClick={onOpen}
      onKeyDown={(event) => {
        // Not the Enter that puts a picked up card down.
        if (event.key !== 'Enter' || event.defaultPrevented || isDragSource) return;
        event.preventDefault();
        onOpen();
      }}
    >
      {card.title}
      {(card.dueDate || assignee) && (
        <div className={styles.details}>
          {card.dueDate && (
            <span className={overdue ? styles.overdue : undefined}>
              <time dateTime={card.dueDate}>{day.format(new Date(card.dueDate))}</time>
              {overdue && <strong> Overdue</strong>}
            </span>
          )}
          {assignee && <span className={styles.assignee}>{assignee}</span>}
        </div>
      )}
    </div>
  );
}
