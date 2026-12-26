import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { MAX_LENGTH } from '../shared/limits.js';
import type { Card, CardFields, User } from '../shared/types.js';
import styles from './CardDialog.module.css';
import { ConfirmDialog } from './ConfirmDialog.js';

/** What a person can change on a card, as the form holds it. */
const fieldsOf = (card: Card) => ({
  title: card.title,
  description: card.description,
  dueDate: card.dueDate ?? '',
  assigneeId: card.assigneeId,
});

interface Props {
  card: Card;
  members: User[];
  /** Why the last change failed. */
  error: string | undefined;
  onSave: (changes: Partial<CardFields>) => Promise<boolean>;
  onDelete: () => Promise<boolean>;
  onClose: () => void;
}

/** A card opened on top of its board. */
export function CardDialog({ card, members, error, onSave, onDelete, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  // What the card held when opened. Only what differs from it is saved.
  const [opened] = useState(() => fieldsOf(card));
  const [fields, setFields] = useState(opened);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // Closed before it is taken away, so that focus returns to where it was.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  const set = (changed: Partial<typeof fields>) => setFields((current) => ({ ...current, ...changed }));

  async function send(change: () => Promise<boolean>) {
    setBusy(true);
    setFailed(false);
    if (await change()) return onClose();
    setFailed(true);
    setBusy(false);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !fields.title.trim()) return;
    const changes: Partial<CardFields> = {};
    if (fields.title !== opened.title) changes.title = fields.title;
    if (fields.description !== opened.description) changes.description = fields.description;
    if (fields.dueDate !== opened.dueDate) changes.dueDate = fields.dueDate || null;
    if (fields.assigneeId !== opened.assigneeId) changes.assigneeId = fields.assigneeId;
    if (Object.keys(changes).length === 0) return onClose();
    void send(() => onSave(changes));
  }

  const listed = fields.assigneeId === null || members.some((member) => member.id === fields.assigneeId);

  return (
    <>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-labelledby="card-heading"
        onCancel={(event) => {
          event.preventDefault();
          if (!busy) onClose();
        }}
        // Some browsers close on a second Escape whatever `onCancel` says.
        onClose={(event) => {
          if (event.currentTarget.open) return;
          // Not while saving: what was typed is needed if that fails.
          if (busy) event.currentTarget.showModal();
          else onClose();
        }}
      >
        <form className={styles.form} onSubmit={save}>
          <h2 id="card-heading">Card</h2>
          <label>
            Title
            <input
              autoFocus
              required
              maxLength={MAX_LENGTH.title}
              value={fields.title}
              readOnly={busy}
              onChange={(event) => set({ title: event.target.value })}
            />
          </label>
          <label>
            Description
            <textarea
              rows={6}
              maxLength={MAX_LENGTH.description}
              value={fields.description}
              readOnly={busy}
              onChange={(event) => set({ description: event.target.value })}
            />
          </label>
          <label>
            Due date
            <input
              type="date"
              min="0001-01-01"
              max="9999-12-31"
              value={fields.dueDate}
              readOnly={busy}
              onChange={(event) => set({ dueDate: event.target.value })}
            />
          </label>
          <label>
            Assignee
            <select
              value={fields.assigneeId ?? ''}
              disabled={busy}
              onChange={(event) => set({ assigneeId: event.target.value ? Number(event.target.value) : null })}
            >
              <option value="">Nobody</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name} ({member.email})
                </option>
              ))}
              {!listed && <option value={fields.assigneeId!}>Someone not in the member list</option>}
            </select>
          </label>
          {failed && error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          <div className={styles.actions}>
            <button type="button" className={styles.delete} disabled={busy} onClick={() => setConfirming(true)}>
              Delete card
            </button>
            <button type="button" className={styles.cancel} disabled={busy} onClick={onClose}>
              Cancel
            </button>
            <button disabled={busy || !fields.title.trim()}>Save</button>
          </div>
        </form>
      </dialog>
      {/* Beside the card's dialog, not in it, so that closing this one leaves that one be. */}
      {confirming && (
        <ConfirmDialog
          heading="Delete card?"
          text={`“${card.title}” will be deleted for good.`}
          onConfirm={() => {
            setConfirming(false);
            void send(onDelete);
          }}
          onCancel={() => setConfirming(false)}
        />
      )}
    </>
  );
}
