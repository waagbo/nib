import { useLayoutEffect, useRef } from 'react';
import styles from './ConfirmDialog.module.css';

interface Props {
  heading: string;
  /** What will be lost. */
  text: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Asks before something is deleted for good. */
export function ConfirmDialog({ heading, text, onConfirm, onCancel }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  // Closed before it is taken away, so that focus returns to where it was.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby="confirm-heading"
      aria-describedby="confirm-text"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onClose={(event) => {
        if (!event.currentTarget.open) onCancel();
      }}
    >
      <h2 id="confirm-heading">{heading}</h2>
      <p id="confirm-text">{text}</p>
      <div className={styles.actions}>
        {/* First, so that it has the focus and a stray Enter deletes nothing. */}
        <button type="button" className={styles.cancel} onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className={styles.confirm} onClick={onConfirm}>
          Delete
        </button>
      </div>
    </dialog>
  );
}
