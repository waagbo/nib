import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Card, List, ListContents, User } from '../shared/api'
import { api } from './api'
import { CardDialog, type CardChanges } from './CardDialog'
import { Cards } from './Cards'
import { useToday } from './dates'
import { memberNames } from './memberNames'
import { useChange } from './useChange'

interface Props {
  path: string
  lists: ListContents[]
  members: User[]
  onLists: (update: (lists: ListContents[]) => ListContents[]) => void
  reloadOrLeave: () => Promise<boolean>
  saving: Parameters<typeof useChange>[1]
}

/** The Board's Lists, side by side, with their Cards. */
export function Lists({ path, lists, members, onLists, reloadOrLeave, saving }: Props) {
  // One message for them all, since what turns out to be deleted takes its own place with it.
  const { change, busy, error, clearError } = useChange(reloadOrLeave, saving)
  const [renaming, setRenaming] = useState<number>()
  const row = useRef<HTMLOListElement>(null)
  const [lastMoved, setLastMoved] = useState<{ id: number }>()
  const [openId, setOpenId] = useState<number>()
  const today = useToday()
  const names = memberNames(members)
  // Gone from the Board, say deleted by someone else, means no longer open.
  const openList = lists.find((list) => list.cards.some((card) => card.id === openId))
  const openCard = openList?.cards.find((card) => card.id === openId)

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

  const updateCards = (listId: number, update: (cards: Card[]) => Card[]) =>
    onLists((current) => current.map((list) => (list.id === listId ? { ...list, cards: update(list.cards) } : list)))

  async function addCard(listId: number, title: string, form: HTMLFormElement) {
    await change(async () => {
      const added = await api<Card>('POST', `/lists/${listId}/cards`, { title })
      updateCards(listId, (cards) => [...cards, added])
      form.reset()
    })
  }

  function openOrClose(id: number | undefined) {
    setOpenId(id)
    clearError()
  }

  async function saveCard({ id, listId }: Card, changes: CardChanges) {
    const saved = await change(async () => {
      const answer = await api<Card>('PATCH', `/cards/${id}`, changes)
      updateCards(listId, (cards) => cards.map((card) => (card.id === id ? answer : card)))
      // A teammate may have given it to someone who joined after this screen loaded.
      if (answer.assigneeId !== null && !names.has(answer.assigneeId)) await reloadOrLeave()
    })
    if (saved) setOpenId(undefined)
  }

  async function removeCard({ id, listId, title }: Card) {
    if (!window.confirm(`Delete the card “${title}”? This cannot be undone.`)) return
    await change(async () => {
      await api('DELETE', `/cards/${id}`)
      updateCards(listId, (cards) => renumbered(cards.filter((card) => card.id !== id)))
    })
  }

  return (
    <section className="lists">
      <h2 id="lists">Lists</h2>
      {/* While a Card is open its errors show there, on top. */}
      {error && !openCard && (
        // Brought into view, since what failed may be far down a long List.
        <p className="error" role="alert" ref={(message) => message?.scrollIntoView({ block: 'nearest' })}>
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
              <Cards
                list={list}
                members={names}
                today={today}
                busy={busy}
                onOpen={(card) => openOrClose(card.id)}
                onAdd={(title, form) => addCard(list.id, title, form)}
              />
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
      {openList && openCard && (
        <CardDialog
          key={openCard.id}
          card={openCard}
          listName={openList.name}
          members={names}
          busy={busy}
          error={error}
          onSave={(changes) => saveCard(openCard, changes)}
          onDelete={() => removeCard(openCard)}
          onClose={() => openOrClose(undefined)}
        />
      )}
    </section>
  )
}

const renumbered = <T,>(items: T[]) => items.map((item, position) => ({ ...item, position }))
