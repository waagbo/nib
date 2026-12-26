import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { Board, BoardContents, User } from '../shared/api'
import { api, isNotFound, messageFor } from './api'
import { Lists } from './Lists'
import { Members } from './Members'
import { useChange } from './useChange'
import { useLoad } from './useLoad'

export function BoardScreen({ user }: { user: User }) {
  const { id = '' } = useParams()
  // Keyed, so that nothing of one Board is left over on the next.
  return <OpenBoard key={id} path={`/boards/${encodeURIComponent(id)}`} user={user} />
}

function OpenBoard({ path, user }: { path: string; user: User }) {
  const { data: board, setData: setBoard, failure } = useLoad<BoardContents>(path)
  const navigate = useNavigate()
  const [renaming, setRenaming] = useState(false)
  const saving = useState(false)
  const { change, busy, error, clearError } = useChange(reloadOrLeave, saving)

  /**
   * Reloads the Board, or if it has gone (say this
   * User has been removed) goes to "My boards". Says whether the Board remains.
   */
  async function reloadOrLeave() {
    try {
      setBoard(await api<BoardContents>('GET', path))
    } catch (failed) {
      if (isNotFound(failed)) {
        await navigate('/', { replace: true, state: { notice: 'That board is no longer available to you.' } })
        return false
      }
    }
    return true
  }

  if (isNotFound(failure)) {
    return (
      <div className="page">
        <h1>Board not found</h1>
        <p>It may have been deleted.</p>
        <Link to="/" className="back">
          My boards
        </Link>
      </div>
    )
  }
  if (failure) {
    return (
      <p className="error" role="alert">
        {messageFor(failure)}
      </p>
    )
  }
  if (!board) return <p>Loading…</p>

  async function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') ?? '')
    const renamed = await change(async () => {
      const answer = await api<Board>('PATCH', path, { name })
      setBoard((current) => current && { ...current, ...answer })
    })
    if (renamed) setRenaming(false)
  }

  async function remove(name: string) {
    if (!window.confirm(`Delete the board “${name}”? This cannot be undone.`)) return
    await change(async () => {
      await api('DELETE', path)
      await navigate('/', { replace: true })
    })
  }

  return (
    <>
      <Link to="/" className="back">
        My boards
      </Link>
      <div className="board-title">
        {renaming ? (
          <form onSubmit={rename}>
            <label>
              Board name
              <input name="name" defaultValue={board.name} autoFocus />
            </label>
            <button className="primary" disabled={busy}>
              Save
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setRenaming(false)
                clearError()
              }}
            >
              Cancel
            </button>
          </form>
        ) : (
          <>
            <h1>{board.name}</h1>
            <button
              type="button"
              onClick={() => {
                setRenaming(true)
                clearError()
              }}
            >
              Rename
            </button>
            {board.ownerId === user.id && (
              <button type="button" className="danger" disabled={busy} onClick={() => remove(board.name)}>
                Delete board
              </button>
            )}
          </>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <Lists
        path={path}
        lists={board.lists}
        members={board.members}
        onLists={(update) => setBoard((current) => current && { ...current, lists: update(current.lists) })}
        reloadOrLeave={reloadOrLeave}
        saving={saving}
      />
      <Members
        path={path}
        board={board}
        user={user}
        onMembers={(update) => setBoard((current) => current && withMembers(current, update(current.members)))}
        reloadOrLeave={reloadOrLeave}
        saving={saving}
      />
    </>
  )
}

/** The Board with these Members. As on the server, a Card loses an Assignee who is not among them. */
function withMembers(board: BoardContents, members: User[]): BoardContents {
  const ids = new Set(members.map((member) => member.id))
  const lists = board.lists.map((list) => ({
    ...list,
    cards: list.cards.map((card) =>
      card.assigneeId === null || ids.has(card.assigneeId) ? card : { ...card, assigneeId: null },
    ),
  }))
  return { ...board, members, lists }
}
