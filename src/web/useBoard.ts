import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, type Board, messageOf } from './api'

/**
 * The board and the changes to it. Changes are sent one at a time, in the order they were made, and the
 * board is read again afterwards, whether they worked or not.
 */
export function useBoard(id: number, logins: number) {
  const [board, setBoard] = useState<Board>()
  const [error, setError] = useState('')
  // The board is deleted, or this person is no longer a member of it.
  const [lost, setLost] = useState(false)
  const queue = useRef(Promise.resolve(true))
  const waiting = useRef(0)

  /** Shows why a request failed. It stays until a change works. */
  const report = useCallback((failure: unknown) => {
    // 401 is the app's business: it asks for the password.
    if (!(failure instanceof ApiError && failure.status === 401)) setError(messageOf(failure))
  }, [])

  const reload = useCallback(async () => {
    try {
      const fresh = await api<Board>('GET', `/api/boards/${id}`)
      // A change made meanwhile is not in this answer. Its own reload follows.
      if (waiting.current === 0) setBoard(fresh)
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 404) {
        setLost(true)
      } else {
        report(failure)
      }
    }
  }, [id, report])

  useEffect(() => {
    reload()
  }, [reload, logins])

  /** Resolves to whether the server accepted the change. `preview` shows it at once. */
  const change = useCallback(
    (send: () => Promise<unknown>, preview?: (board: Board) => Board) => {
      if (preview) setBoard((current) => current && preview(current))
      waiting.current++
      queue.current = queue.current.then(async () => {
        let worked = false
        try {
          await send()
          worked = true
          setError('')
        } catch (failure) {
          if (failure instanceof ApiError && failure.status === 404) {
            setError('That was already deleted. The board has been reloaded.')
          } else {
            report(failure)
          }
        }
        waiting.current--
        await reload()
        return worked
      })
      return queue.current
    },
    [reload, report],
  )

  const clearError = useCallback(() => setError(''), [])

  return { board, error, lost, change, report, clearError }
}

export type Change = ReturnType<typeof useBoard>['change']
