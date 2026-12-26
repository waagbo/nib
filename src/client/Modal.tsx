import { useEffect, useRef, type ReactNode } from "react";
import styles from "./Modal.module.css";

/** A dialog on top of the page. Without `onClose` it cannot be dismissed. */
export function Modal({ label, onClose, children }: { label: string; onClose?: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={styles.dialog}
      aria-label={label}
      // Escape is handled here: left to itself, the browser closes the dialog on the second press.
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        onClose?.();
      }}
      onCancel={(event) => {
        event.preventDefault();
        onClose?.();
      }}
      onPointerDown={(event) => (pressedOutside.current = event.target === ref.current)}
      onClick={(event) => {
        if (pressedOutside.current && event.target === ref.current) onClose?.();
      }}
    >
      <div className={styles.content}>{children}</div>
    </dialog>
  );
}
