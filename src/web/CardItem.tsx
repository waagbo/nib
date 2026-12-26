import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { Board, Card } from './api'
import styles from './CardItem.module.css'
import { formatDate, useToday } from './dates'

export function CardFace({ card, board, lifted }: { card: Card; board: Board; lifted?: boolean }) {
  const assignee = board.members.find((member) => member.id === card.assigneeId)
  // Overdue from the day after the due date. Such dates compare as text.
  const overdue = useToday() > (card.dueDate ?? '9999-99-99')
  return (
    <div className={lifted ? `${styles.card} ${styles.lifted}` : styles.card}>
      <span data-card-title>{card.title}</span>
      {(card.dueDate || assignee) && (
        <span className={styles.details}>
          {card.dueDate && (
            <span className={overdue ? styles.overdue : undefined}>
              {overdue && <strong>Overdue</strong>} {formatDate(card.dueDate)}
            </span>
          )}
          {assignee && <span className={styles.assignee}>{assignee.name}</span>}
        </span>
      )}
    </div>
  )
}

type Props = { card: Card; board: Board; onOpen: (cardId: number) => void }

export function CardItem({ card, board, onOpen }: Props) {
  const { setNodeRef, attributes, listeners, transform, transition, isDragging } = useSortable({ id: `card-${card.id}` })

  return (
    <li
      ref={setNodeRef}
      className={isDragging ? styles.placeholder : styles.item}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...attributes}
      {...listeners}
      data-id={`card-${card.id}`}
      aria-label={`Card: ${card.title}`}
      onClick={() => onOpen(card.id)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && !isDragging) {
          event.preventDefault()
          onOpen(card.id)
        } else {
          listeners?.onKeyDown?.(event)
        }
      }}
    >
      <CardFace card={card} board={board} />
    </li>
  )
}
