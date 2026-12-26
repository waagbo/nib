import { useState } from 'react';
import { messageOf } from './api';

interface DeleteButtonProps {
  button: string;
  /** The name of the button for a screen reader, such as "Delete list Done". */
  label: string;
  /** What the browser asks before the deletion. */
  question: string;
  onDelete: () => unknown;
}

/** Asks for confirmation before the deletion of a board or a list. */
export function DeleteButton({ button, label, question, onDelete }: DeleteButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    if (!window.confirm(question)) return;
    setBusy(true);
    setError('');
    try {
      await onDelete();
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }

  return (
    <>
      <button type="button" data-danger aria-label={label} disabled={busy} onClick={remove}>
        {button}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
