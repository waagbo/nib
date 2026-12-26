import { useEffect, useRef, useState, type FormEvent } from 'react';
import { maxCardDescription, maxCardTitle, type Card, type UpdateCardBody, type User } from '../../shared/api';
import { message, RequestError } from '../api';
import styles from './CardDialog.module.css';

interface Props {
  /** The card as it was when opened. Only what differs from this is saved. */
  card: Card;
  members: User[];
  onSave: (changes: UpdateCardBody) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
}

/** What can't be sent as typed, or nothing. */
function problemWith(title: string, description: string, date: HTMLInputElement) {
  // Counted in code points, as the server does.
  if (!title.trim()) return 'A card needs a title.';
  if ([...title.trim()].length > maxCardTitle) return `The title can have at most ${maxCardTitle} characters.`;
  if ([...description].length > maxCardDescription) return `The description can have at most ${maxCardDescription} characters.`;
  // A half-typed or impossible date reads as empty, which would clear the due date.
  if (date.validity.badInput || !/^(\d{4}-\d\d-\d\d)?$/.test(date.value)) return 'Enter a whole date that exists, or clear it.';
}

/** A card, on top of the board, with every field. */
export function CardDialog({ card, members, onSave, onDelete, onClose }: Props) {
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  const [dueDate, setDueDate] = useState(card.dueDate ?? '');
  const [assigneeId, setAssigneeId] = useState(card.assigneeId ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const date = useRef<HTMLInputElement>(null);
  /**
   * Fields sent by a save whose answer never came, or was a server error. The server may hold
   * them, so they are sent again even if put back to how they were.
   */
  const unsure = useRef(new Set<keyof UpdateCardBody>());

  useEffect(() => {
    const element = dialog.current!;
    if (element.open) return;
    element.showModal();
    // Not a field, which on a phone would bring up the keyboard at once.
    element.focus();
  }, []);

  // Nothing may close a card while it is being saved, or what was typed could be lost. The keys
  // are watched on the window, because the focus leaves a button that gets disabled.
  useEffect(() => {
    if (!busy) return;
    const hold = (event: KeyboardEvent) => event.key === 'Escape' && event.preventDefault();
    window.addEventListener('keydown', hold, true);
    return () => window.removeEventListener('keydown', hold, true);
  }, [busy]);

  /** Closing this way hands the focus back to the card. */
  const close = () => dialog.current?.close();

  async function attempt(what: () => Promise<void>, failed: string) {
    setBusy(true);
    setError('');
    try {
      await what();
      close();
    } catch (failure) {
      setError(`${failed}: ${message(failure)}`);
      setBusy(false);
    }
  }

  async function send(changes: UpdateCardBody) {
    try {
      await onSave(changes);
    } catch (failure) {
      // A 4xx is a refusal: nothing was saved. No answer (0) or a 5xx leaves it open.
      if (!(failure instanceof RequestError && failure.status >= 400 && failure.status < 500)) {
        for (const field of Object.keys(changes) as (keyof UpdateCardBody)[]) unsure.current.add(field);
      }
      throw failure;
    }
  }

  /** Emptying the state is not enough: a half-typed date is already empty there. */
  function clearDate() {
    const input = date.current!;
    // Chrome ignores emptying a field with no value, so give it one first.
    input.value = '2000-01-01';
    input.value = '';
    setDueDate('');
    setError('');
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const problem = problemWith(title, description, date.current!);
    if (problem) return setError(problem);
    const now = { title: title.trim(), description, dueDate: dueDate || null, assigneeId: assigneeId || null };
    const changes: UpdateCardBody = Object.fromEntries(
      Object.entries(now).filter(([key]) => {
        const field = key as keyof typeof now;
        return now[field] !== card[field] || unsure.current.has(field);
      }),
    );
    if (Object.keys(changes).length === 0) return close();
    void attempt(() => send(changes), 'Not saved');
  }

  function remove() {
    if (window.confirm('Delete this card? This cannot be undone.')) void attempt(onDelete, 'Not deleted');
  }

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-label="Card"
      tabIndex={-1}
      // A phone's back gesture asks this way.
      onCancel={(event) => busy && event.preventDefault()}
      onClose={(event) => {
        // The event comes later, and by then the dialog may have been opened again.
        if (!event.currentTarget.open) onClose();
      }}
    >
      <form onSubmit={submit} noValidate>
        <fieldset className={styles.fields} disabled={busy}>
          <label>
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label>
            Description
            <textarea rows={6} value={description} onChange={(e) => setDescription(e.target.value)} />
          </label>
          <label htmlFor="card-due-date">Due date</label>
          <div className={styles.date}>
            <input
              id="card-due-date"
              ref={date}
              type="date"
              max="9999-12-31"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
            />
            {/* Always there: a half-typed date reads as empty, and needs clearing all the same. */}
            <button type="button" onClick={clearDate}>
              Clear date
            </button>
          </div>
          <label>
            Assignee
            <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Nobody</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
              {assigneeId && !members.some((member) => member.id === assigneeId) && (
                <option value={assigneeId}>No longer a member</option>
              )}
            </select>
          </label>
          {error && <p role="alert">{error}</p>}
          <div className={styles.buttons}>
            <button>Save</button>
            <button type="button" onClick={close}>
              Cancel
            </button>
            <button type="button" className={styles.delete} onClick={remove}>
              Delete card
            </button>
          </div>
        </fieldset>
      </form>
    </dialog>
  );
}
