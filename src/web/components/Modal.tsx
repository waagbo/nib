import { useEffect, useRef, type ReactNode } from 'react';
import styles from './Modal.module.css';

/** A dialog over the page. Escape calls onClose, and does nothing without it. */
export function Modal({ label, onClose, children }: { label: string; onClose?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.modal}
      aria-label={label}
      // Handled here, so the browser never closes the dialog on its own.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        onClose?.();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      // A browser may close it all the same, on a second Escape in a row. It is
      // only gone when it is taken off the page, so it opens again.
      onClose={(event) => event.currentTarget.showModal()}
    >
      {children}
    </dialog>
  );
}
