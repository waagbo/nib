import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Card, User } from "../shared/types";
import styles from "./CardTile.module.css";
import { shortDate } from "./dates";

export function CardFace({ card, members, today }: { card: Card; members: User[]; today: string }) {
  const assignee = members.find((member) => member.id === card.assigneeId);
  const overdue = card.dueDate !== null && card.dueDate < today;
  return (
    <>
      <span className={styles.title}>{card.title}</span>
      {(card.dueDate || assignee) && (
        <span className={styles.details}>
          {card.dueDate && (
            <span className={overdue ? styles.overdue : undefined}>
              {overdue ? "Overdue: " : "Due "}
              {shortDate(card.dueDate)}
            </span>
          )}
          {assignee && <span className={styles.who}>{assignee.name}</span>}
        </span>
      )}
    </>
  );
}

type Props = { card: Card; members: User[]; today: string; onOpen: (id: number) => void };

export function CardTile({ card, members, today, onOpen }: Props) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({
    id: `card-${card.id}`,
  });
  return (
    <li className={styles.item}>
      <div
        ref={setNodeRef}
        className={isDragging ? `${styles.card} ${styles.dragging}` : styles.card}
        style={{ transform: CSS.Translate.toString(transform), transition }}
        {...attributes}
        {...listeners}
        onClick={() => onOpen(card.id)}
        onKeyDown={(event) => {
          // Space lifts the card, Enter opens it.
          if (event.key === "Enter" && !isDragging) {
            event.preventDefault();
            onOpen(card.id);
          } else {
            listeners?.onKeyDown?.(event);
          }
        }}
      >
        <CardFace card={card} members={members} today={today} />
      </div>
    </li>
  );
}
