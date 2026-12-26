import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { useBlocker } from 'react-router'
import type { Card } from '../shared/api'

/** What can be edited here, as the fields hold it. */
type Fields = { title: string; description: string; dueDate: string; assigneeId: string }

const discardQuestion = 'Discard your unsaved changes?'

export type CardChanges = Partial<Pick<Card, 'title' | 'description' | 'dueDate' | 'assigneeId'>>

interface Props {
  card: Card
  listName: string
  /** The Board's other Lists, in order. */
  otherLists: { id: number; name: string }[]
  /** The Board's Members' ids and names, in the order to offer them. */
  members: Map<number, string>
  busy: boolean
  error: string | undefined
  onSave: (changes: CardChanges) => void
  /** Moves the Card to the end of the List, leaving it open with what has been typed. */
  onMove: (listId: number) => void
  onDelete: () => void
  onClose: () => void
}

/** A textarea gives back `\n` for any line break, which must not count as an edit. */
const fieldsOf = (card: Card): Fields => ({
  title: card.title,
  description: card.description.replace(/\r\n?/g, '\n'),
  dueDate: card.dueDate ?? '',
  assigneeId: String(card.assigneeId ?? ''),
})

/** The open Card, on top of the Board. */
export function CardDialog(props: Props) {
  const { card, listName, otherLists, members, busy, error, onSave, onMove, onDelete, onClose } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const dateInput = useRef<HTMLInputElement>(null)
  // Only what has been typed, so that the rest follows the Card if the Board is reloaded.
  const [edits, setEdits] = useState<Partial<Fields>>({})
  const [badDate, setBadDate] = useState(false)
  const listChoice = useRef<HTMLSelectElement>(null)
  const [chosenList, setChosenList] = useState('')
  // A List that has since gone, or that the Card is now in, is no longer a choice.
  const destination = otherLists.find((list) => String(list.id) === chosenList)
  const [moving, setMoving] = useState(false)

  const saved = fieldsOf(card)
  const fields = { ...saved, ...edits }
  // Someone chosen here who has since stopped being a Member is no longer a choice.
  if (fields.assigneeId && !members.has(Number(fields.assigneeId))) fields.assigneeId = saved.assigneeId
  const changes: CardChanges = {}
  // The server trims a title, so spaces around it are no change.
  if (fields.title.trim() !== saved.title) changes.title = fields.title
  if (fields.description !== saved.description) changes.description = fields.description
  if (fields.dueDate !== saved.dueDate) changes.dueDate = fields.dueDate || null
  if (fields.assigneeId !== saved.assigneeId) changes.assigneeId = Number(fields.assigneeId) || null
  const unsaved = Object.keys(changes).length > 0

  /** A field typed back to what it was is no edit, and goes on following the Card. */
  const edit = (field: keyof Fields, value: string) =>
    setEdits(({ [field]: _, ...others }) => (value === saved[field] ? others : { ...others, [field]: value }))

  // Closed before it is removed, so that the browser gives the focus back to where it was.
  useLayoutEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  // The browser's Back and Forward. Not the app's own navigation, say away from a Board that has gone.
  const blocker = useBlocker(({ historyAction }) => unsaved && historyAction === 'POP')
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    if (window.confirm(discardQuestion)) blocker.proceed()
    else blocker.reset()
  }, [blocker])

  // Reloading or closing the page.
  useEffect(() => {
    if (!unsaved) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  // The button that moved it lost the focus while disabled, so give it to the choice.
  useEffect(() => {
    if (!moving || busy) return
    setMoving(false)
    listChoice.current?.focus()
  }, [moving, busy])

  function move(listId: number) {
    setChosenList('')
    setMoving(true)
    onMove(listId)
  }

  /** Says whether it closed. */
  function close() {
    if (busy) return false
    // A half-typed date reads as empty, but is still something typed.
    if ((unsaved || dateInput.current!.validity.badInput) && !window.confirm(discardQuestion)) return false
    onClose()
    return true
  }

  function save(event: FormEvent) {
    event.preventDefault()
    // Saved as it reads, a half-typed date would clear the due date.
    const incomplete = dateInput.current!.validity.badInput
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
        {otherLists.length > 0 && (
          <div className="field-with-button">
            <label>
              Move to list
              <select
                ref={listChoice}
                value={destination ? chosenList : ''}
                disabled={busy}
                onChange={(event) => setChosenList(event.target.value)}
              >
                <option value="">Choose a list</option>
                {otherLists.map((list) => (
                  <option key={list.id} value={list.id}>
                    {list.name}
                  </option>
                ))}
              </select>
            </label>
            {/* A button, so that going through the choices by keyboard moves nothing. */}
            <button type="button" disabled={busy || !destination} onClick={() => move(destination!.id)}>
              Move
            </button>
          </div>
        )}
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
        <div className="field-with-button">
          <label>
            Due date
            <input
              ref={dateInput}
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
              dateInput.current!.value = ''
              setBadDate(false)
              edit('dueDate', '')
            }}
          >
            Clear due date
          </button>
        </div>
        <label>
          Assignee
          <select value={fields.assigneeId} disabled={busy} onChange={(event) => edit('assigneeId', event.target.value)}>
            <option value="">No one</option>
            {[...members].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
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
