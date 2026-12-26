import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import type { Card } from '../shared/api'

/** What can be edited here, as the fields hold it. */
type Fields = { title: string; description: string; dueDate: string }

export type CardChanges = Partial<Pick<Card, 'title' | 'description' | 'dueDate'>>

interface Props {
  card: Card
  listName: string
  busy: boolean
  error: string | undefined
  onSave: (changes: CardChanges) => void
  onDelete: () => void
  onClose: () => void
}

/** A textarea gives back `\n` for any line break, which must not count as an edit. */
const fieldsOf = (card: Card): Fields => ({
  title: card.title,
  description: card.description.replace(/\r\n?/g, '\n'),
  dueDate: card.dueDate ?? '',
})

/** The open Card, on top of the Board. */
export function CardDialog({ card, listName, busy, error, onSave, onDelete, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const date = useRef<HTMLInputElement>(null)
  // Only what has been typed, so that the rest follows the Card if the Board is reloaded.
  const [edits, setEdits] = useState<Partial<Fields>>({})
  const [badDate, setBadDate] = useState(false)

  const saved = fieldsOf(card)
  const fields = { ...saved, ...edits }
  const changes: CardChanges = {}
  // The server trims a title, so spaces around it are no change.
  if (fields.title.trim() !== saved.title) changes.title = fields.title
  if (fields.description !== saved.description) changes.description = fields.description
  if (fields.dueDate !== saved.dueDate) changes.dueDate = fields.dueDate || null
  const unsaved = Object.keys(changes).length > 0

  const edit = (field: keyof Fields, value: string) => setEdits((current) => ({ ...current, [field]: value }))

  // Closed before it is removed, so that the browser gives the focus back to where it was.
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  // Covers reloading or leaving the page.
  useEffect(() => {
    if (!unsaved) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  /** Says whether it closed. */
  function close() {
    if (busy) return false
    // A half-typed date reads as empty, but is still something typed.
    if ((unsaved || date.current!.validity.badInput) && !window.confirm('Discard your unsaved changes?')) return false
    onClose()
    return true
  }

  function save(event: FormEvent) {
    event.preventDefault()
    // Saved as it reads, a half-typed date would clear the due date.
    const incomplete = date.current!.validity.badInput
    setBadDate(incomplete)
    if (incomplete) return
    if (unsaved) onSave(changes)
    else onClose()
  }

  return (
    <dialog
      ref={dialog}
      className="open-card"
      aria-labelledby="open-card"
      // Escape is handled as a key press too, since a browser may not let `cancel` be refused twice.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        close()
      }}
      // A phone's back button or gesture.
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      // The browser closed it regardless.
      onClose={() => {
        if (dialog.current && !dialog.current.open && !close()) dialog.current.showModal()
      }}
    >
      <form onSubmit={save} noValidate>
        <h2 id="open-card">Card</h2>
        <p className="hint">In {listName}</p>
        <label>
          Title
          <input value={fields.title} readOnly={busy} onChange={(event) => edit('title', event.target.value)} />
        </label>
        <label>
          Description
          <textarea
            rows={6}
            value={fields.description}
            readOnly={busy}
            onChange={(event) => edit('description', event.target.value)}
          />
        </label>
        <div className="due-field">
          <label>
            Due date
            <input
              ref={date}
              type="date"
              max="9999-12-31"
              value={fields.dueDate}
              readOnly={busy}
              onChange={(event) => {
                setBadDate(false)
                edit('dueDate', event.target.value)
              }}
            />
          </label>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              // Also empties a half-typed date, which setting the value alone would leave.
              date.current!.value = ''
              setBadDate(false)
              edit('dueDate', '')
            }}
          >
            Clear due date
          </button>
        </div>
        {(badDate || error) && (
          <p className="error" role="alert">
            {badDate ? 'Due date is not a complete date' : error}
          </p>
        )}
        <div className="dialog-actions">
          <button className="primary" disabled={busy}>
            Save
          </button>
          <button type="button" disabled={busy} onClick={close}>
            Close
          </button>
          <button type="button" className="danger" disabled={busy} onClick={onDelete}>
            Delete card
          </button>
        </div>
      </form>
    </dialog>
  )
}
