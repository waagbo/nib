import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import type { Board } from '../shared/api'
import { api, messageFor } from './api'
import { useLoad } from './useLoad'

export function MyBoards() {
  const { data: boards, failure } = useLoad<Board[]>('/boards')

  return (
    <div className="page">
      <h1>My boards</h1>
      {failure ? (
        <p className="error" role="alert">
          {messageFor(failure)}
        </p>
      ) : !boards ? (
        <p>Loading…</p>
      ) : (
        <>
          {boards.length === 0 ? (
            <p>You have no boards yet. Make your first one:</p>
          ) : (
            <ul className="boards">
              {boards.map((board) => (
                <li key={board.id}>
                  <Link to={`/boards/${board.id}`}>{board.name}</Link>
                </li>
              ))}
            </ul>
          )}
          <NewBoard />
        </>
      )}
    </div>
  )
}

function NewBoard() {
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      const board = await api<Board>('POST', '/boards', { name })
      await navigate(`/boards/${board.id}`)
    } catch (failure) {
      setError(messageFor(failure))
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="new-board">
      <label>
        Board name
        <input value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <button className="primary" disabled={busy}>
        Create board
      </button>
    </form>
  )
}
