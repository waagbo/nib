import { useEffect } from 'react'

let unsaved = false

export const discard = () => confirm('Throw away your unsaved text?')

export const hasUnsaved = () => unsaved

/** Whether it is all right to leave the page that is shown. Asks if text would be lost. */
export const leaving = () => !unsaved || discard()

/** Marks that there is unsaved text, also towards the browser when the tab is closed or reloaded. */
export function useUnsaved(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return
    unsaved = true
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    addEventListener('beforeunload', warn)
    return () => {
      unsaved = false
      removeEventListener('beforeunload', warn)
    }
  }, [dirty])
}
