import type { FormEvent } from 'react'
import type { Card, ListContents } from '../shared/api'
import { DragCard } from './CardDrag'
import { formatDate } from './dates'

interface Props {
  list: ListContents
  /** The Board's Members' ids and names. */
  members: Map<number, string>
  today: string
  busy: boolean
  onOpen: (card: Card) => void
  onAdd: (title: string, form: HTMLFormElement) => void
}

/** A List's Cards, in order, and the way to add one. */
export function Cards({ list, members, today, busy, onOpen, onAdd }: Props) {
  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    onAdd(String(new FormData(form).get('title') ?? ''), form)
  }

  return (
    <>
      <ol className="cards" aria-label={`Cards in ${list.name}`}>
        {list.cards.map((card) => (
          <DragCard key={card.id} card={card} disabled={busy} onOpen={() => onOpen(card)}>
            <CardFace card={card} members={members} today={today} />
          </DragCard>
        ))}
      </ol>
      {/* The server checks the title, so that every error reads the same way. */}
      <form onSubmit={add} className="new-card">
        <input
          name="title"
          aria-label={`New card in ${list.name}`}
          placeholder="New card"
          autoComplete="off"
          readOnly={busy}
        />
        <button aria-label={`Add card to ${list.name}`} disabled={busy}>
          Add card
        </button>
      </form>
    </>
  )
}

/** What a Card shows on the Board. */
export function CardFace({ card, members, today }: { card: Card; members: Map<number, string>; today: string }) {
  return (
    <>
      <span className="card-title">{card.title}</span>
      {card.dueDate && (
        <span className="due">
          Due {formatDate(card.dueDate)}
          {/* A Card is Overdue from the day after its due date. */}
          {card.dueDate < today && <strong className="overdue">Overdue</strong>}
        </span>
      )}
      {card.assigneeId !== null && members.has(card.assigneeId) && (
        <span className="assignee">Assignee: {members.get(card.assigneeId)}</span>
      )}
    </>
  )
}
