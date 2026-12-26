import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Card, ListWithCards, User } from '../shared/api';
import { AddForm } from './AddForm';
import { api } from './api';
import { CardFace } from './CardFace';
import { DeleteButton } from './DeleteButton';
import styles from './BoardPage.module.css';
import { listDropId, type DropData } from './drag';
import { Rename } from './Rename';
import { saveName } from './saveName';

interface BoardListProps {
  list: ListWithCards;
  isLast: boolean;
  /** Puts the list at this position, from 0. */
  onMove: (position: number) => void;
  /** Shows a new name that the server has. */
  onRenamed: (name: string) => void;
  onDelete: () => void;
  members: User[];
  today: string;
  onOpen: (card: Card) => void;
  onChange: () => Promise<void>;
}

export function BoardList({ list, isLast, onMove, onRenamed, onDelete, members, today, onOpen, onChange }: BoardListProps) {
  const data: DropData = { type: 'list', listId: list.id };
  const { setNodeRef } = useDroppable({ id: listDropId(list.id), data });

  return (
    <section ref={setNodeRef} className={styles.list} aria-label={list.name}>
      <h2>{list.name}</h2>
      <div className={styles.actions}>
        <button
          type="button"
          aria-label={`Move list ${list.name} left`}
          title="Move left"
          disabled={list.position === 0}
          onClick={() => onMove(list.position - 1)}
        >
          ←
        </button>
        <button
          type="button"
          aria-label={`Move list ${list.name} right`}
          title="Move right"
          disabled={isLast}
          onClick={() => onMove(list.position + 1)}
        >
          →
        </button>
        <Rename
          name={list.name}
          button="Rename"
          label={`Rename list ${list.name}`}
          field="New list name"
          onRename={(name) => saveName(`/api/lists/${list.id}`, { name }, () => onRenamed(name.trim()), onChange)}
        />
        <DeleteButton
          button="Delete"
          label={`Delete list ${list.name}`}
          question={`Delete the list "${list.name}" and its cards?`}
          onDelete={onDelete}
        />
      </div>
      <SortableContext items={list.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
        <ul className={styles.cards}>
          {list.cards.map((card) => (
            <BoardCard key={card.id} card={card} members={members} today={today} onOpen={onOpen} />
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

interface BoardCardProps {
  card: Card;
  members: User[];
  today: string;
  onOpen: (card: Card) => void;
}

function BoardCard({ card, members, today, onOpen }: BoardCardProps) {
  const data: DropData = { type: 'card', listId: card.listId };
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: card.id,
    data,
  });

  return (
    <li
      ref={setNodeRef}
      className={isDragging ? `${styles.card} ${styles.dragging}` : styles.card}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      {/* A drag does not end in a click, so only a click opens the card. */}
      <button
        type="button"
        ref={setActivatorNodeRef}
        className={styles.open}
        aria-describedby={attributes['aria-describedby']}
        {...listeners}
        onClick={() => onOpen(card)}
      >
        <CardFace card={card} members={members} today={today} />
      </button>
    </li>
  );
}
