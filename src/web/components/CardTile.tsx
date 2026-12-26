import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Card, User } from '../../shared/types';
import { formatDate } from '../dates';
import styles from './CardTile.module.css';

interface FaceProps {
  card: Card;
  assignee?: User;
  today: string;
}

export function CardFace({ card, assignee, today }: FaceProps) {
  const overdue = card.dueDate !== null && card.dueDate < today;
  return (
    <>
      <span className={styles.title}>{card.title}</span>
      {(card.dueDate || assignee) && (
        <span className={styles.details}>
          {card.dueDate && (
            <span className={overdue ? styles.overdue : styles.due}>
              {overdue ? 'Overdue: ' : 'Due '}
              {formatDate(card.dueDate)}
            </span>
          )}
          {assignee && <span className={styles.assignee}>{assignee.name}</span>}
        </span>
      )}
    </>
  );
}

export function CardTile({ onOpen, ...face }: FaceProps & { onOpen: () => void }) {
  const { card } = face;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `card-${card.id}`,
    data: { listId: card.listId },
  });
  return (
    <li
      ref={setNodeRef}
      className={`${styles.card} ${isDragging ? styles.dragging : ''}`}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      onClick={onOpen}
      onKeyDown={(event) => {
        // Enter opens the card, Space lifts it.
        if (event.key === 'Enter' && !isDragging) {
          event.preventDefault();
          onOpen();
        } else {
          listeners?.onKeyDown?.(event);
        }
      }}
      onContextMenu={(event) => event.preventDefault()}
    >
      <CardFace {...face} />
    </li>
  );
}
