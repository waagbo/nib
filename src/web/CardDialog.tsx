import { type FormEvent, useState } from 'react'
import { api, type Board, type Card } from './api'
import styles from './CardDialog.module.css'
import { Modal } from './Modal'
import { discard, useUnsaved } from './unsaved'
import type { Change } from './useBoard'

type Edits = Partial<Pick<Card, 'title' | 'description' | 'dueDate' | 'assigneeId'>>

type Props = {
  card: Card
  /** Why the card cannot be saved any more, when it cannot. */
  gone: string | false
  board: Board
  change: Change
  error: string
  onClose: () => void
}

export function CardDialog({ card, gone, board, change, error, onClose }: Props) {
  // Only what this person changed. It is all that is sent, and it survives the board being read again.
  const [edits, setEdits] = useState<Edits>({})
  const [busy, setBusy] = useState(false)
  // Someone chosen who has since left the board is no longer a choice.
  const changes = { ...edits }
  if (changes.assigneeId != null && !board.members.some((member) => member.id === changes.assigneeId)) {
    delete changes.assigneeId
  }
  const shown = { ...card, ...changes }
  const dirty = Object.keys(changes).length > 0
  useUnsaved(dirty)

  function edit<K extends keyof Edits>(field: K, value: Card[K]) {
    setEdits((current) => {
      const next: Edits = { ...current, [field]: value }
      if (value === card[field]) delete next[field]
      return next
    })
  }

  function close() {
    if (!busy && (!dirty || discard())) onClose()
  }

  async function send(request: () => Promise<unknown>) {
    setBusy(true)
    if (await change(request)) onClose()
    else setBusy(false)
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (dirty && !gone) send(() => api('PATCH', `/api/cards/${card.id}`, changes))
  }

  function remove() {
    if (confirm(`Delete the card "${card.title}"? This cannot be undone.`)) {
      send(() => api('DELETE', `/api/cards/${card.id}`))
    }
  }

  return (
    <Modal label="Card" onDismiss={close}>
      <form className={styles.form} onSubmit={save}>
        {gone && <p role="alert">{gone} Copy anything you want to keep.</p>}
        {error && !gone && <p role="alert">{error}</p>}
        <fieldset disabled={busy} className={styles.fields}>
          <label>
            Title
            <input value={shown.title} onChange={(e) => edit('title', e.target.value)} />
          </label>
          <label>
            Description
            <textarea
              rows={8}
              value={shown.description}
              onChange={(e) => edit('description', e.target.value)}
            />
          </label>
          <div className={styles.pair}>
            <label>
              Due date
              <input type="date" value={shown.dueDate ?? ''} onChange={(e) => edit('dueDate', e.target.value || null)} />
            </label>
            <label>
              Assigned to
              <select
                value={shown.assigneeId ?? ''}
                onChange={(e) => edit('assigneeId', e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">Nobody</option>
                {board.members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </fieldset>
        <div className={styles.buttons}>
          <button type="submit" disabled={busy || !!gone || !dirty}>
            Save
          </button>
          <button type="button" onClick={close}>
            Close
          </button>
          {!gone && (
            <button type="button" className={`danger ${styles.delete}`} disabled={busy} onClick={remove}>
              Delete card
            </button>
          )}
        </div>
      </form>
    </Modal>
  )
}
