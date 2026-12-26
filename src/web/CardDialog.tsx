import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { ApiError } from './api.ts';
import styles from './CardDialog.module.css';
import { type Draft, keepDraft, readDraft } from './drafts.ts';
import { nameAndEmail } from './names.ts';
import { closeTo, useUnsaved } from './router.tsx';
import type { Card, User } from './types.ts';

/** The fields of a card as the server takes them. */
export interface CardChanges {
  title?: string;
  description?: string;
  dueDate?: string | null;
  assigneeId?: number | null;
}

type Fields = Required<Draft>;
type Field = keyof Fields;

const LABELS: Record<Field, string> = {
  title: 'Title',
  description: 'Description',
  dueDate: 'Due date',
  assigneeId: 'Assignee',
};
const fieldsOf = (card: Card): Fields => ({
  title: card.title,
  description: card.description,
  dueDate: card.dueDate ?? '',
  assigneeId: card.assigneeId === null ? '' : String(card.assigneeId),
});

/** Titles are trimmed by the server, so spaces around one change nothing. */
const same = (field: Field, typed: string, saved: string) => (field === 'title' ? typed.trim() : typed) === saved;

/** What was kept for this card, without what it has by now. */
function restore(userId: number, cardId: number, card: Card | undefined): Draft {
  const draft = readDraft(userId, cardId);
  if (!card) return draft;
  const saved = fieldsOf(card);
  for (const field of Object.keys(draft) as Field[]) {
    if (same(field, draft[field]!, saved[field])) delete draft[field];
  }
  return draft;
}

interface Props {
  userId: number;
  boardId: number;
  cardId: number;
  /** Undefined when the board no longer has it. */
  card: Card | undefined;
  members: User[];
  boardGone: boolean;
  save: (changes: CardChanges) => Promise<void>;
  remove: (title: string) => Promise<void>;
}

export function CardDialog({ userId, boardId, cardId, card, members, boardGone, save, remove }: Props) {
  // The card as it was last seen, for when it is deleted while it is open.
  const known = useRef(card);
  if (card) known.current = card;
  const saved = known.current && fieldsOf(known.current);

  // Only what the user has changed; every other field shows the card as it is now.
  const [edits, setEdits] = useState<Draft>(() => restore(userId, cardId, card));
  const [busy, setBusy] = useState<'save' | 'delete'>();
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  // A save that failed may still have reached the server, so what is there may be either.
  const unsure = useRef(new Set<Field>());
  const sending = useRef(false);
  /** Deleted here, so that nothing of it is left to keep. */
  const removed = useRef(false);
  const dateField = useRef<HTMLInputElement>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  const member = (id: string) => members.find((m) => String(m.id) === id);
  // Someone was chosen who has been removed since. The server would refuse them, so the
  // choice is taken back here; the rest of what was typed stays.
  const [choiceLost, setChoiceLost] = useState(false);
  if (!boardGone && edits.assigneeId && !member(edits.assigneeId)) {
    setEdits(({ assigneeId, ...rest }) => rest);
    setChoiceLost(true);
  }

  const differs = (field: Field) => {
    const value = edits[field];
    if (value === undefined) return false;
    return !saved || unsure.current.has(field) || !same(field, value, saved[field]);
  };
  const changed = (Object.keys(edits) as Field[]).filter(differs);
  /** A date with only some of it typed: the field gives no value for it. */
  const halfDate = () => dateField.current?.validity.badInput ?? false;

  // After every render: whether a date is half typed is known only to the field.
  useEffect(() => {
    const kept = removed.current ? [] : changed.filter((field) => field !== 'dueDate' || !halfDate());
    keepDraft(userId, cardId, Object.fromEntries(kept.map((field) => [field, edits[field]])));
  });

  useUnsaved({
    sending: () => sending.current,
    unsaved: () => !removed.current && (changed.length > 0 || halfDate()),
    question: 'Discard what you have changed on this card and not saved?',
    discard: () => {
      removed.current = true;
      keepDraft(userId, cardId, {});
    },
  });

  const close = () => {
    if (busy) return;
    closeTo(`/boards/${boardId}`);
  };

  function edit(field: Field, value: string) {
    if (field === 'assigneeId') setChoiceLost(false);
    setEdits((old) => {
      const next = { ...old, [field]: value };
      if (value === saved?.[field] && !unsure.current.has(field)) delete next[field];
      return next;
    });
  }

  /** Runs a save or a deletion, and shows how it failed. */
  async function attempt(what: 'save' | 'delete', act: () => Promise<void>) {
    sending.current = true;
    setBusy(what);
    setError('');
    try {
      await act();
      return true;
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 404) setNotFound(true);
      else setError((failure as Error).message);
      setBusy(undefined);
      return false;
    } finally {
      sending.current = false;
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    // Only what was changed is sent, so that someone else's change to the rest stays.
    const changes: CardChanges = {};
    for (const field of changed) {
      const value = edits[field]!;
      if (field === 'dueDate') changes.dueDate = value || null;
      else if (field === 'assigneeId') changes.assigneeId = value ? Number(value) : null;
      else changes[field] = value;
    }
    const send = () =>
      save(changes).catch((failure) => {
        // A refusal saved nothing; after any other failure the server may have saved it.
        const refused = failure instanceof ApiError && failure.status >= 400 && failure.status < 500;
        if (!refused) for (const field of changed) unsure.current.add(field);
        throw failure;
      });
    if (changed.length && !(await attempt('save', send))) return;
    unsure.current.clear();
    setEdits({});
    setChoiceLost(false);
    setBusy(undefined);
  }

  async function deleteCard() {
    if (!window.confirm(`Delete the card “${saved!.title}”? This cannot be undone.`)) return;
    if (!(await attempt('delete', () => remove(saved!.title)))) return;
    removed.current = true;
    keepDraft(userId, cardId, {});
    // Not when "back" has closed it already, which would leave the board too.
    if (mounted.current) closeTo(`/boards/${boardId}`);
  }

  // While it is being deleted here, its going is no news.
  const gone = boardGone || notFound || (!card && busy !== 'delete');
  // The board says it itself when there is nothing typed to keep.
  if (boardGone && !changed.length) return null;

  const value = (field: Field) => edits[field] ?? saved?.[field] ?? '';
  /** A value as it is read, where the field itself is not there to show it. */
  const shown = (field: Field) => {
    if (field !== 'assigneeId') return value(field) || 'None';
    const chosen = member(value(field));
    return chosen ? nameAndEmail(chosen) : 'Nobody';
  };
  const input = (field: Field) => ({
    value: value(field),
    readOnly: busy !== undefined,
    onChange: (event: { target: { value: string } }) => edit(field, event.target.value),
  });

  if (gone) {
    return (
      <Modal cardId={cardId} close={close}>
        <p role="alert">
          {boardGone ? 'This board does not exist, or you have no access to it.' : 'This card no longer exists.'}
        </p>
        {changed.length > 0 && (
          <>
            <p>What you typed was not saved:</p>
            {changed.map((field) => (
              <label key={field}>
                {LABELS[field]}
                {field === 'description' ? (
                  <textarea readOnly rows={8} value={value(field)} />
                ) : (
                  <input readOnly value={shown(field)} />
                )}
              </label>
            ))}
          </>
        )}
        <div className={styles.buttons}>
          <button type="button" onClick={close}>
            Close
          </button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal cardId={cardId} close={close}>
      <form onSubmit={submit}>
        <label>
          {LABELS.title}
          <input required {...input('title')} />
        </label>
        <label>
          {LABELS.description}
          <textarea rows={8} {...input('description')} />
        </label>
        <label>
          {LABELS.dueDate}
          <input ref={dateField} type="date" max="9999-12-31" {...input('dueDate')} />
        </label>
        <label>
          {LABELS.assigneeId}
          <select
            value={value('assigneeId')}
            // A select cannot be read-only.
            disabled={busy !== undefined}
            onChange={(event) => edit('assigneeId', event.target.value)}
          >
            <option value="">Nobody</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {nameAndEmail(m)}
              </option>
            ))}
          </select>
        </label>
        {choiceLost && <p role="status">The member you chose is no longer on this board.</p>}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <div className={styles.buttons}>
          <button disabled={busy !== undefined}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
          <button type="button" disabled={busy !== undefined} onClick={close}>
            Close
          </button>
          {changed.length > 0 && <span role="status">Not saved yet</span>}
          <button type="button" className={styles.delete} disabled={busy !== undefined} onClick={deleteCard}>
            {busy === 'delete' ? 'Deleting…' : 'Delete card'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** On top of the board, which cannot be used until it is closed. */
function Modal({ cardId, close, children }: { cardId: number; close: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current!.showModal();
    // Not a field, which would bring up a phone's keyboard before anything is read.
    dialog.current!.focus();
    // Back to the card on the board, for whoever uses the keyboard.
    return () => document.querySelector<HTMLElement>(`[data-card="${cardId}"]`)?.focus({ preventScroll: true });
  }, [cardId]);
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      tabIndex={-1}
      aria-label="Card"
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        close();
      }}
      // The other ways a browser has to close a dialog, such as a phone's back gesture.
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      // A browser may close it all the same; it stays until the address says otherwise.
      onClose={() => {
        dialog.current!.showModal();
        close();
      }}
    >
      {children}
    </dialog>
  );
}
