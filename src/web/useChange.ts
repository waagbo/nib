import type { Dispatch, SetStateAction } from 'react'
import { useState } from 'react'
import { messageFor } from './api'

/**
 * For the requests that change something. `change` makes one and says whether it
 * worked. After a failure the screen may be out of date, so `reloadOrLeave`
 * catches it up and says whether this screen remains, to show the error on.
 * `saving` is shared by everything on the screen, so that only one change is made
 * at a time.
 */
export function useChange(
  reloadOrLeave: () => Promise<boolean>,
  [busy, setBusy]: [boolean, Dispatch<SetStateAction<boolean>>],
) {
  const [error, setError] = useState<string>()

  async function change(request: () => Promise<void>) {
    setBusy(true)
    setError(undefined)
    try {
      await request()
      return true
    } catch (failed) {
      if (await reloadOrLeave()) setError(messageFor(failed))
      return false
    } finally {
      setBusy(false)
    }
  }

  return { change, busy, error, clearError: () => setError(undefined) }
}
