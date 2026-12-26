import { useState } from 'react';
import { api, ApiError, messageOf } from './api';

interface DeleteButtonProps {
  button: string;
  /** The name of the button for a screen reader, such as "Delete list Done". */
  label: string;
  /** What the browser asks before the deletion. */
  question: string;
  /** The API path of the board or list. */
  path: string;
  /** The next step, such as a new load of the board. */
  onDeleted: () => unknown;
}

/** Asks for confirmation, and then deletes a board or a list. */
export function DeleteButton({ button, label, question, path, onDeleted }: DeleteButtonProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function remove() {
    if (!window.confirm(question)) return;
    setBusy(true);
    setError('');
    try {
      try {
        await api('DELETE', path);
      } catch (e) {
        // With 404, it was gone before this.
        if (!(e instanceof ApiError && e.status === 404)) throw e;
      }
      await onDeleted();
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }

  return (
    <>
      <button type="button" aria-label={label} disabled={busy} onClick={remove}>
        {button}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
