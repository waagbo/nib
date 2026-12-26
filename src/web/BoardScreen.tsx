import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { Board, BoardContents, User } from '../shared/api'
import { api, isNotFound, messageFor } from './api'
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
  const [gone, setGone] = useState(false)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  /** Makes a change to the Board, and says whether it worked. */
  async function change(request: () => Promise<void>) {
    setBusy(true)
    setError(undefined)
    try {
      await request()
      return true
    } catch (failed) {
      if (isNotFound(failed)) setGone(true)
      else setError(messageFor(failed))
      return false
    } finally {
      setBusy(false)
    }
  }

  if (gone || isNotFound(failure)) {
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
                setError(undefined)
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
                setError(undefined)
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
    </>
  )
}
