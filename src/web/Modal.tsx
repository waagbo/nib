import { useEffect, useRef, type ReactNode } from 'react';

/** A dialog on top of the page. Esc asks to close it; the owner decides. */
export function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const element = dialog.current!;
    element.showModal();
    return () => {
      element.close();
      before?.focus();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={label}
      onCancel={(event) => (event.preventDefault(), onClose())}
      onKeyDown={(event) => event.key === 'Escape' && (event.preventDefault(), onClose())}
      // A browser may close a dialog on a repeated Esc without asking: open it again.
      onClose={() => dialog.current?.isConnected && !dialog.current.open && dialog.current.showModal()}
    >
      {children}
    </dialog>
  );
}
