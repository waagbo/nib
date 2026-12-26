/** What every dialog on top of the board does, so that unsaved text is not lost by accident. */
import { useEffect, useLayoutEffect, useRef, type KeyboardEvent, type SyntheticEvent } from 'react';
import { guardBack } from './navigation.js';

interface Options {
  /** What the dialog edits, such as "card". */
  thing: string;
  /** What is being done to it right now, such as "saved". */
  busy: string | undefined;
  /** True while there is something unsaved. */
  dirty: boolean;
  onClose: () => void;
  /** True when a touch screen should not bring up the keyboard as the dialog opens. */
  noKeyboardOnTouch?: boolean;
}

export function useModalDialog({ thing, busy, dirty, onClose, noKeyboardOnTouch = false }: Options) {
  const ref = useRef<HTMLDialogElement>(null);
  /** False once the dialog is gone, while a request of it still runs. */
  const open = useRef(true);
  // A layout effect, so that the dialog is closed while it is still on the page.
  useLayoutEffect(() => {
    open.current = true;
    const element = ref.current!;
    if (!element.open) {
      element.showModal();
      // The first field would get the focus, and a phone would put its keyboard over half of the dialog.
      if (noKeyboardOnTouch && matchMedia('(pointer: coarse)').matches) element.focus();
    }
    return () => {
      open.current = false;
      // Gives the focus back to where it was.
      element.close();
    };
  }, [noKeyboardOnTouch]);

  /** Asks before something would be lost from view. */
  function mayClose(): boolean {
    if (busy) {
      return window.confirm(`The ${thing} is still being ${busy}. Close it anyway? You will be told if that fails.`);
    }
    return !dirty || window.confirm(`Close the ${thing} and discard your unsaved changes?`);
  }
  const close = () => {
    if (mayClose()) onClose();
  };

  // The back button and leaving the page would lose the text too.
  const unsaved = dirty || busy !== undefined;
  const ask = useRef(mayClose);
  ask.current = mayClose;
  useEffect(() => guardBack(() => ask.current()), []);
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const dialogProps = {
    ref,
    // So that the dialog itself can take the focus.
    tabIndex: -1,
    // Escape is taken here, before the browser closes the dialog by itself.
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close();
    },
    onCancel: (event: SyntheticEvent) => {
      event.preventDefault();
      close();
    },
  };
  return { open, close, dialogProps };
}
