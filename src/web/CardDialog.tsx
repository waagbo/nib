import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { ApiError } from './api.ts';
import styles from './CardDialog.module.css';
import { keepDraft, readDraft } from './drafts.ts';
import { closeTo, useUnsaved } from './router.tsx';
import type { Card } from './types.ts';

/** The fields of a card as the server takes them. */
export interface CardChanges {
  title?: string;
  description?: string;
  dueDate?: string | null;
}

/** The fields as they are typed; an empty due date is none. */
type Fields = { title: string; description: string; dueDate: string };
type Field = keyof Fields;

const LABELS: Record<Field, string> = { title: 'Title', description: 'Description', dueDate: 'Due date' };
const fieldsOf = (card: Card): Fields => ({
  title: card.title,
  description: card.description,
  dueDate: card.dueDate ?? '',
});

interface Props {
  userId: number;
  boardId: number;
  cardId: number;
  /** Undefined when the board no longer has it. */
  card: Card | undefined;
  boardGone: boolean;
  save: (changes: CardChanges) => Promise<void>;
  remove: () => Promise<void>;
}

export function CardDialog({ userId, boardId, cardId, card, boardGone, save, remove }: Props) {
  // The card as it was last seen, for when it is deleted while it is open.
  const known = useRef(card);
  if (card) known.current = card;
  const saved = known.current && fieldsOf(known.current);

  // Only what the user has changed; every other field shows the card as it is now.
  const [edits, setEdits] = useState<Partial<Fields>>(() => {
    const description = readDraft(userId, cardId);
    return description === undefined || description === card?.description ? {} : { description };
  });
  const [busy, setBusy] = useState<'save' | 'delete'>();
  const [error, setError] = useState('');
  const [notFound, setNotFound] = useState(false);
  // A save that failed may still have reached the server, so what is there may be either.
  const unsure = useRef(new Set<Field>());
  const deleted = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);

  /** Titles are trimmed by the server, so spaces around one change nothing. */
  const differs = (field: Field) => {
    const value = edits[field];
    if (value === undefined) return false;
    if (!saved || unsure.current.has(field)) return true;
    return (field === 'title' ? value.trim() : value) !== saved[field];
  };
  const changed = (Object.keys(edits) as Field[]).filter(differs);

  const draft = differs('description') ? edits.description : undefined;
  useEffect(() => keepDraft(userId, cardId, draft), [userId, cardId, draft]);

  useUnsaved(
    () => !deleted.current && changed.length > 0,
    'Discard what you have changed on this card and not saved?',
    () => keepDraft(userId, cardId, undefined),
  );

  const close = () => {
    if (busy) return;
    closeTo(`/boards/${boardId}`);
  };

  function edit(field: Field, value: string) {
    setEdits((old) => {
      const next = { ...old, [field]: value };
      if (value === saved?.[field] && !unsure.current.has(field)) delete next[field];
      return next;
    });
  }

  /** Runs a save or a deletion, and shows how it failed. */
  async function attempt(what: 'save' | 'delete', act: () => Promise<void>) {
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
    setBusy(undefined);
  }

  async function deleteCard() {
    if (!window.confirm(`Delete the card “${saved!.title}”? This cannot be undone.`)) return;
    deleted.current = true;
    if (!(await attempt('delete', remove))) {
      deleted.current = false;
      return;
    }
    keepDraft(userId, cardId, undefined);
    // Not when "back" has closed it already, which would leave the board too.
    if (mounted.current) closeTo(`/boards/${boardId}`);
  }

  // While it is being deleted here, its going is no news.
  const gone = boardGone || notFound || (!card && busy !== 'delete');
  // The board says it itself when there is nothing typed to keep.
  if (boardGone && !changed.length) return null;

  const value = (field: Field) => edits[field] ?? saved?.[field] ?? '';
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
                  <input readOnly value={value(field) || 'None'} />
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
          <input type="date" max="9999-12-31" {...input('dueDate')} />
        </label>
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
