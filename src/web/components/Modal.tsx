import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  label: string;
  /** Escape or a click beside the box. Without it, the box cannot be dismissed. */
  onDismiss?: () => void;
  children: ReactNode;
}

export function Modal({ label, onDismiss, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedBeside = useRef(false);

  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-label={label}
      // The browser would close the box by itself on a second Escape, so handle the key here.
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          onDismiss?.();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        onDismiss?.();
      }}
      // Selecting text and letting go outside the box must not dismiss it.
      onPointerDown={(event) => (pressedBeside.current = isBeside(event))}
      onClick={(event) => {
        if (pressedBeside.current && isBeside(event)) onDismiss?.();
      }}
    >
      {children}
    </dialog>
  );
}

function isBeside(event: React.MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return (
    event.clientX < box.left ||
    event.clientX > box.right ||
    event.clientY < box.top ||
    event.clientY > box.bottom
  );
}
