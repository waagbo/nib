import { useEffect, useState } from 'react'
import { AddForm } from './AddForm'
import { api, type BoardSummary, messageOf } from './api'
import styles from './Boards.module.css'

export function Boards({ go, logins }: { go: (to: string) => void; logins: number }) {
  const [boards, setBoards] = useState<BoardSummary[]>()
  const [error, setError] = useState('')

  useEffect(() => {
    setError('')
    api<BoardSummary[]>('GET', '/api/boards').then(setBoards, (failure) => setError(messageOf(failure)))
  }, [logins])

  async function create(name: string) {
    try {
      const board = await api<BoardSummary>('POST', '/api/boards', { name })
      go(`/boards/${board.id}`)
      return true
    } catch (failure) {
      setError(messageOf(failure))
      return false
    }
  }

  return (
    <main className={styles.page}>
      <h1>My boards</h1>
      {error && <p role="alert">{error}</p>}
      <ul className={styles.boards}>
        {boards?.map((board) => (
          <li key={board.id}>
            <a
              href={`/boards/${board.id}`}
              onClick={(event) => {
                event.preventDefault()
                go(`/boards/${board.id}`)
              }}
            >
              {board.name}
            </a>
          </li>
        ))}
      </ul>
      {boards?.length === 0 && <p>You have no boards yet. Make the first one below.</p>}
      <AddForm label="Board name" button="Create board" maxLength={100} onAdd={create} />
    </main>
  )
}
