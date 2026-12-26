import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Card, ListWithCards } from '../shared/api';
import { AddForm } from './AddForm';
import { api } from './api';
import styles from './BoardPage.module.css';
import { listDropId, type DropData } from './drag';

export function BoardList({ list, onChange }: { list: ListWithCards; onChange: () => Promise<void> }) {
  const data: DropData = { type: 'list', listId: list.id };
  const { setNodeRef } = useDroppable({ id: listDropId(list.id), data });

  return (
    <section ref={setNodeRef} className={styles.list} aria-label={list.name}>
      <h2>{list.name}</h2>
      <SortableContext items={list.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
        <ul className={styles.cards}>
          {list.cards.map((card) => (
            <BoardCard key={card.id} card={card} />
          ))}
        </ul>
      </SortableContext>
      <AddForm
        label="Card title"
        button="Add card"
        onAdd={async (title) => {
          await api('POST', `/api/lists/${list.id}/cards`, { title });
          await onChange();
        }}
      />
    </section>
  );
}

function BoardCard({ card }: { card: Card }) {
  const data: DropData = { type: 'card', listId: card.listId };
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: card.id, data });

  return (
    <li
      ref={setNodeRef}
      className={isDragging ? `${styles.card} ${styles.dragging}` : styles.card}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...listeners}
    >
      {card.title}
    </li>
  );
}
