import { CollisionPriority } from '@dnd-kit/abstract';
import { useDroppable } from '@dnd-kit/react';
import type { Card, List } from '../../shared/api';
import { AddForm } from '../AddForm';
import { BoardCard } from './BoardCard';
import styles from './BoardScreen.module.css';

export function BoardList({ list, cards, onAddCard }: { list: List; cards: Card[]; onAddCard: (title: string) => Promise<void> }) {
  // The list itself is a target, so that a card can be dropped where there is no card: an empty
  // list, or below the last one. Low priority, so that a card under the pointer wins.
  const { ref } = useDroppable({ id: list.id, type: 'list', accept: 'card', collisionPriority: CollisionPriority.Low });

  return (
    <section className={styles.list} ref={ref} aria-label={list.name}>
      <h2>{list.name}</h2>
      <div className={styles.cards}>
        {cards.map((card, index) => (
          <BoardCard key={card.id} card={card} listId={list.id} index={index} />
        ))}
      </div>
      <AddForm label="New card title" button="Add card" onAdd={onAddCard} />
    </section>
  );
}
