import { useSortable } from '@dnd-kit/react/sortable';
import type { Card } from '../../shared/api';
import { cardCollision } from './cardCollision';
import styles from './BoardScreen.module.css';

export function BoardCard({ card, listId, index }: { card: Card; listId: string; index: number }) {
  const { ref, isDragSource } = useSortable({
    id: card.id,
    index,
    group: listId,
    type: 'card',
    accept: 'card',
    collisionDetector: cardCollision,
  });

  return (
    <div ref={ref} className={styles.card} data-testid="card" data-dragging={isDragSource || undefined}>
      {card.title}
    </div>
  );
}
