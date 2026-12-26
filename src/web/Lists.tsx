import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { List, ListContents } from '../shared/api'
import { api } from './api'
import { useChange } from './useChange'

interface Props {
  path: string
  lists: ListContents[]
  onLists: (update: (lists: ListContents[]) => ListContents[]) => void
  reloadOrLeave: () => Promise<boolean>
  saving: Parameters<typeof useChange>[1]
}

/** The Board's Lists, side by side. */
export function Lists({ path, lists, onLists, reloadOrLeave, saving }: Props) {
  // One message for them all, since a List that turns out to be deleted takes its own place with it.
  const { change, busy, error, clearError } = useChange(reloadOrLeave, saving)
  const [renaming, setRenaming] = useState<number>()
  const row = useRef<HTMLOListElement>(null)
  const [lastMoved, setLastMoved] = useState<{ id: number }>()

  // On a narrow screen a move can carry a List out of sight, so follow it.
  useEffect(() => {
    if (!lastMoved) return
    row.current?.querySelector(`[data-list="${lastMoved.id}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [lastMoved])

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const name = String(new FormData(form).get('name') ?? '')
    await change(async () => {
      const added = await api<List>('POST', `${path}/lists`, { name })
      onLists((current) => [...current, { ...added, cards: [] }])
      form.reset()
    })
  }

  async function rename(event: FormEvent<HTMLFormElement>, id: number) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') ?? '')
    const renamed = await change(async () => {
      const answer = await api<List>('PATCH', `/lists/${id}`, { name })
      onLists((current) => current.map((list) => (list.id === id ? { ...list, ...answer } : list)))
    })
    if (renamed) setRenaming(undefined)
  }

  async function move(id: number, position: number) {
    await change(async () => {
      const answer = await api<List>('PATCH', `/lists/${id}`, { position })
      onLists((current) => {
        const moved = current.find((list) => list.id === id)
        if (!moved) return current
        const others = current.filter((list) => list !== moved)
        return renumbered(others.toSpliced(answer.position, 0, moved))
      })
      // Others may have changed the order since this screen loaded it.
      await reloadOrLeave()
      setLastMoved({ id })
    })
  }

  async function remove({ id, name }: List) {
    if (!window.confirm(`Delete the list “${name}” and its cards? This cannot be undone.`)) return
    await change(async () => {
      await api('DELETE', `/lists/${id}`)
      onLists((current) => renumbered(current.filter((list) => list.id !== id)))
    })
  }

  return (
    <section className="lists">
      <h2 id="lists">Lists</h2>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="lists-row">
        <ol aria-labelledby="lists" ref={row}>
          {lists.map((list, index) => (
            <li key={list.id} data-list={list.id}>
              {renaming === list.id ? (
                <form onSubmit={(event) => rename(event, list.id)}>
                  <label>
                    List name
                    <input name="name" defaultValue={list.name} autoFocus />
                  </label>
                  <button className="primary" disabled={busy}>
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setRenaming(undefined)
                      clearError()
                    }}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <h3>{list.name}</h3>
                  <div className="list-actions">
                    <button
                      type="button"
                      aria-label={`Move ${list.name} left`}
                      disabled={busy || index === 0}
                      onClick={() => move(list.id, index - 1)}
                    >
                      ← Move left
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${list.name} right`}
                      disabled={busy || index === lists.length - 1}
                      onClick={() => move(list.id, index + 1)}
                    >
                      Move right →
                    </button>
                    <button
                      type="button"
                      aria-label={`Rename ${list.name}`}
                      disabled={busy}
                      onClick={() => {
                        setRenaming(list.id)
                        clearError()
                      }}
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      className="danger"
                      aria-label={`Delete ${list.name}`}
                      disabled={busy}
                      onClick={() => remove(list)}
                    >
                      Delete
                    </button>
                  </div>
                </>
              )}
            </li>
          ))}
        </ol>
        {/* The server checks the name, so that every error reads the same way. */}
        <form onSubmit={add} className="new-list">
          <label>
            New list
            <input name="name" autoComplete="off" readOnly={busy} />
          </label>
          <button className="primary" disabled={busy}>
            Add list
          </button>
        </form>
      </div>
    </section>
  )
}

const renumbered = (lists: ListContents[]) => lists.map((list, position) => ({ ...list, position }))
