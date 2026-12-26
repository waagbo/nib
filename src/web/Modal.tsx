import { type ReactNode, useEffect, useRef } from 'react'
import styles from './Modal.module.css'

/** On top of everything else. Without `onDismiss` it cannot be dismissed. */
export function Modal({ label, onDismiss, children }: { label: string; onDismiss?: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const element = dialog.current!
    if (!element.open) element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className={styles.modal}
      aria-label={label}
      // The browser would close it by itself, so Escape is taken over.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        onDismiss?.()
      }}
      onCancel={(event) => {
        event.preventDefault()
        onDismiss?.()
      }}
      // Some browsers close it in spite of that, on the second try. It opens again.
      onClose={() => {
        if (dialog.current?.isConnected && !dialog.current.open) dialog.current.showModal()
      }}
    >
      {children}
    </dialog>
  )
}
