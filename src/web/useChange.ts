import { useState } from 'react'
import { isNotFound, messageFor } from './api'

/**
 * For the requests that change something. `change` makes one and says whether it
 * worked. When something was not there, `checkStillThere` decides whether the
 * screen has been left, and otherwise the error is shown like any other.
 */
export function useChange(checkStillThere: () => Promise<boolean>) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  async function change(request: () => Promise<void>) {
    setBusy(true)
    setError(undefined)
    try {
      await request()
      return true
    } catch (failed) {
      if (!isNotFound(failed) || (await checkStillThere())) setError(messageFor(failed))
      return false
    } finally {
      setBusy(false)
    }
  }

  return { change, busy, error, clearError: () => setError(undefined) }
}
