import { useEffect, useRef, useState } from 'react'
import { AddForm } from './AddForm'
import { api, ApiError, type Card, messageOf, type User } from './api'
import styles from './BoardPage.module.css'
import { CardDialog } from './CardDialog'
import { Lists } from './Lists'
import { MembersDialog } from './MembersDialog'
import { Name } from './Name'
import { hasUnsaved } from './unsaved'
import { useBoard } from './useBoard'

type Props = { id: number; user: User; go: (to: string, message?: string) => void; logins: number }

export function BoardPage({ id, user, go, logins }: Props) {
  const { board, error, lost, change, clearError } = useBoard(id, logins)
  const [openId, setOpenId] = useState<number>()
  // The open card as last seen, so it stays on screen if someone else deletes it.
  const seen = useRef<Card>(undefined)
  const [showMembers, setShowMembers] = useState(false)
  const [failure, setFailure] = useState('')
  // Back to the front page, but not while that would throw away what someone has written.
  useEffect(() => {
    if (lost && (openId === undefined || !hasUnsaved())) {
      go('/', 'That board no longer exists, or you are no longer a member of it.')
    }
  }, [lost, openId, go])

  if (!board) return error ? <p role="alert">{error}</p> : null

  const open = board.lists.flatMap((list) => list.cards).find((card) => card.id === openId)
  if (open) seen.current = open

  const owner = board.ownerId === user.id
  const url = `/api/boards/${board.id}`

  /** Deletes the board, or leaves it: there is no board to read again afterwards. */
  async function quit(path: string) {
    try {
      await api('DELETE', path)
      go('/')
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) go('/', 'That board was already gone.')
      else setFailure(messageOf(error))
    }
  }

  function deleteBoard() {
    if (confirm(`Delete the board "${board!.name}" with all its lists and cards? This cannot be undone.`)) quit(url)
  }

  function leave() {
    if (confirm(`Leave the board "${board!.name}"? Cards assigned to you will have nobody.`)) {
      quit(`${url}/members/${user.id}`)
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.bar}>
        <Name value={board.name} label="Board name" onSave={(name) => change(() => api('PATCH', url, { name }))}>
          {(edit) => (
            <>
              <h1>{board.name}</h1>
              {owner && (
                <>
                  <button type="button" onClick={edit}>
                    Rename board
                  </button>
                  <button type="button" className="danger" onClick={deleteBoard}>
                    Delete board
                  </button>
                </>
              )}
            </>
          )}
        </Name>
        <button
          type="button"
          onClick={() => {
            clearError()
            setShowMembers(true)
          }}
        >
          Members ({board.members.length})
        </button>
      </div>
      {(failure || error) && (
        <p role="alert" className={styles.error}>
          {failure || error}
        </p>
      )}
      <Lists
        board={board}
        change={change}
        onOpen={(cardId) => {
          clearError()
          setOpenId(cardId)
        }}
      >
        <div className={styles.newList}>
          <AddForm
            label="New list name"
            button="Add list"
            maxLength={100}
            onAdd={(name) => change(() => api('POST', `/api/boards/${board.id}/lists`, { name }))}
          />
        </div>
      </Lists>
      {showMembers && (
        <MembersDialog
          board={board}
          user={user}
          change={change}
          error={failure || error}
          onLeave={leave}
          onClose={() => setShowMembers(false)}
        />
      )}
      {openId !== undefined && seen.current && (
        <CardDialog
          key={openId}
          card={seen.current}
          gone={
            lost
              ? 'This board was deleted, or you are no longer a member of it.'
              : !open && 'This card was deleted by someone else.'
          }
          board={board}
          change={change}
          error={error}
          onClose={() => setOpenId(undefined)}
        />
      )}
    </main>
  )
}
