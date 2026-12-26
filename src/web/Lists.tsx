import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { Card, List, ListContents, User } from '../shared/api'
import { api } from './api'
import { CardDialog, type CardChanges } from './CardDialog'
import { CardDrag, DropList } from './CardDrag'
import { CardFace, Cards } from './Cards'
import { useToday } from './dates'
import { memberNames } from './memberNames'
import { moveCard } from './moveCard'
import { useChange } from './useChange'

interface Props {
  path: string
  lists: ListContents[]
  members: User[]
  onLists: (update: (lists: ListContents[]) => ListContents[]) => void
  reloadOrLeave: () => Promise<boolean>
  saving: Parameters<typeof useChange>[1]
}

/** A position past the end of any List, so that a Card goes last even if teammates have added some. */
const END = Number.MAX_SAFE_INTEGER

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

  // A Card moved while open is drawn anew, so the focus cannot simply go back to where it was.
  const lastOpenId = useRef<number>(undefined)
  useEffect(() => {
    if (openId === undefined && lastOpenId.current !== undefined && document.activeElement === document.body) {
      row.current?.querySelector<HTMLElement>(`[data-card="${lastOpenId.current}"] button`)?.focus()
    }
    lastOpenId.current = openId
  }, [openId])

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

  async function moveList(id: number, position: number) {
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

  async function saveCard({ id, listId, position }: Card, changes: CardChanges) {
    const saved = await change(async () => {
      const answer = await api<Card>('PATCH', `/cards/${id}`, changes)
      updateCards(listId, (cards) => cards.map((card) => (card.id === id ? answer : card)))
      // A teammate may have moved it, or given it to someone who joined, since this screen loaded.
      const moved = answer.listId !== listId || answer.position !== position
      if (moved || (answer.assigneeId !== null && !names.has(answer.assigneeId))) await reloadOrLeave()
    })
    if (saved) setOpenId(undefined)
  }

  /** Shows the Card in its new place at once, and then saves it there. */
  async function moveCardTo({ id }: Card, listId: number, position: number) {
    const before = lists
    await change(async () => {
      onLists((current) => moveCard(current, id, listId, position))
      try {
        await api<Card>('POST', `/cards/${id}/move`, { listId, position })
      } catch (failed) {
        // Put back here, since the server may be out of reach for a reload too.
        onLists(() => before)
        throw failed
      }
      // Others may have changed the order since this screen loaded it.
      await reloadOrLeave()
    })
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
        <CardDrag
          lists={lists}
          preview={(card) => <CardFace card={card} members={names} today={today} />}
          onMove={moveCardTo}
        >
          {(shown) => (
            <ol aria-labelledby="lists" ref={row}>
              {shown.map((list, index) => (
                <DropList key={list.id} list={list}>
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
                          onClick={() => moveList(list.id, index - 1)}
                        >
                          ← Move left
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${list.name} right`}
                          disabled={busy || index === shown.length - 1}
                          onClick={() => moveList(list.id, index + 1)}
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
                </DropList>
              ))}
            </ol>
          )}
        </CardDrag>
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
          otherLists={lists.filter((list) => list !== openList)}
          members={names}
          busy={busy}
          error={error}
          onSave={(changes) => saveCard(openCard, changes)}
          onMove={(listId) => moveCardTo(openCard, listId, END)}
          onDelete={() => removeCard(openCard)}
          onClose={() => openOrClose(undefined)}
        />
      )}
    </section>
  )
}

const renumbered = <T,>(items: T[]) => items.map((item, position) => ({ ...item, position }))
