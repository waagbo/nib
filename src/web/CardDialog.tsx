import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Card, PatchCardBody } from '../shared/api';
import { api, messageOf } from './api';
import styles from './CardDialog.module.css';

interface CardDialogProps {
  /** The card as it was when the member opened it. */
  card: Card;
  listName: string | undefined;
  /** Loads the board again, after a save or a deletion. */
  onChanged: () => Promise<void>;
  onClose: () => void;
}

/** The card screen, on top of the board. */
export function CardDialog({ card, listName, onChanged, onClose }: CardDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  const [dueDate, setDueDate] = useState(card.dueDate ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);

  async function change(request: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await request();
    } catch (e) {
      setError(messageOf(e));
      return setBusy(false);
    }
    await onChanged();
    dialog.current?.close();
  }

  function save(event: FormEvent) {
    event.preventDefault();
    // Only the changed fields, so that this save does not undo the work of a different member.
    const body: PatchCardBody = {
      ...(title !== card.title && { title }),
      ...(description !== card.description && { description }),
      ...(dueDate !== (card.dueDate ?? '') && { dueDate: dueDate || null }),
    };
    if (Object.keys(body).length === 0) return dialog.current!.close();
    void change(() => api('PATCH', `/api/cards/${card.id}`, body));
  }

  function remove() {
    if (window.confirm(`Delete the card "${card.title}"?`)) void change(() => api('DELETE', `/api/cards/${card.id}`));
  }

  return (
    <dialog ref={dialog} className={styles.dialog} aria-label="Card" onClose={onClose}>
      {/* The server checks the lengths. `maxLength` counts some characters two times. */}
      <form className={styles.form} onSubmit={save}>
        {listName !== undefined && <p>In the list {listName}</p>}
        <label>
          Title <input value={title} onChange={(e) => setTitle(e.target.value)} required />
        </label>
        <label>
          Description <textarea rows={8} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label>
          Due date
          <input type="date" max="9999-12-31" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
        </label>
        {dueDate && (
          <button type="button" onClick={() => setDueDate('')}>
            Remove due date
          </button>
        )}
        {error && <p role="alert">{error}</p>}
        <div className={styles.actions}>
          <button disabled={busy}>Save</button>
          <button type="button" onClick={() => dialog.current!.close()}>
            Close
          </button>
          <button type="button" className={styles.delete} disabled={busy} onClick={remove}>
            Delete card
          </button>
        </div>
      </form>
    </dialog>
  );
}
