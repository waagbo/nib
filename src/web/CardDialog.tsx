/** One card on top of the board, to edit every field and to delete it. */
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { Card, CardFields, User } from '../shared/types.js';
import { ApiError } from './api.js';
import { LoadError } from './components.js';
import { guardBack } from './navigation.js';

export type Change = 'saved' | 'deleted';

interface Props {
  /** The card as it was when it was opened. */
  opened: Card;
  /** The card as the board has it now, or undefined when it has been deleted. */
  card: Card | undefined;
  members: User[];
  /** Why the board could not be loaded again, if it could not. */
  loadError: string | undefined;
  onReload: () => void;
  onSave: (changes: Partial<CardFields>) => Promise<void>;
  onDelete: () => Promise<void>;
  describeFailure: (change: Change, error: unknown) => string;
  /** A change failed after the card was closed. */
  onFailedElsewhere: (change: Change, error: unknown, title: string) => void;
  onAlreadyDeleted: (title: string) => void;
  onClose: () => void;
}

export function CardDialog(props: Props) {
  const [last, setLast] = useState(props.opened);
  if (props.card && props.card !== last) setLast(props.card);
  const card = props.card ?? last;
  const gone = !props.card;

  // Only what the user has changed, so that the other fields follow the board.
  const [draft, setDraft] = useState<Partial<CardFields>>({});
  const [busy, setBusy] = useState<Change>();
  const [error, setError] = useState<string>();
  const values: CardFields = { ...card, ...draft };
  // A field that matches the card is no change: it is dropped, and follows the board from then on.
  const entries = Object.entries(draft);
  const changed = entries.filter(([name, value]) => value !== card[name as keyof CardFields]);
  if (changed.length < entries.length) setDraft(Object.fromEntries(changed) as Partial<CardFields>);
  const dirty = changed.length > 0;
  const edit = (change: Partial<CardFields>) => setDraft((current) => ({ ...current, ...change }));

  const dialog = useRef<HTMLDialogElement>(null);
  const open = useRef(true);
  // A layout effect, so that the dialog is closed while it is still on the page.
  useLayoutEffect(() => {
    open.current = true;
    const element = dialog.current!;
    if (!element.open) element.showModal();
    return () => {
      open.current = false;
      // Gives the focus back to where it was.
      element.close();
    };
  }, []);

  /** Asks before something would be lost from view. */
  function mayClose(): boolean {
    if (busy) {
      return window.confirm(`The card is still being ${busy}. Close it anyway? You will be told if that fails.`);
    }
    return !dirty || window.confirm('Close the card and discard your unsaved changes?');
  }
  const close = () => {
    if (mayClose()) props.onClose();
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

  async function run(change: Change, work: () => Promise<void>) {
    setBusy(change);
    setError(undefined);
    try {
      await work();
      // Not when the user has closed the card: another one may be open by now.
      if (open.current) props.onClose();
    } catch (caught) {
      const deletedBefore = change === 'deleted' && caught instanceof ApiError && caught.status === 404;
      if (!open.current) {
        if (!deletedBefore) props.onFailedElsewhere(change, caught, card.title);
      } else if (deletedBefore) {
        props.onAlreadyDeleted(card.title);
        props.onClose();
      } else {
        setError(props.describeFailure(change, caught));
        setBusy(undefined);
      }
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (dirty && !busy && !gone) void run('saved', () => props.onSave(draft));
  }

  function remove() {
    if (window.confirm(`Delete the card “${card.title}”? This cannot be undone.`)) void run('deleted', props.onDelete);
  }

  const locked = busy !== undefined;
  const assigneeIsMember = props.members.some((member) => member.id === values.assigneeId);
  return (
    <dialog
      ref={dialog}
      className="card-dialog"
      aria-labelledby="card-heading"
      // Escape is taken here, before the browser closes the dialog by itself.
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        close();
      }}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <h2 id="card-heading">Card</h2>
      {/* The one on the board is out of reach while the card is open. */}
      {props.loadError && <LoadError message={props.loadError} onRetry={props.onReload} />}
      <form onSubmit={save}>
        {/* Each label beside its field: around it, its name would take in what the field holds. */}
        <div className="field">
          <label htmlFor="card-title">Title</label>
          <input
            id="card-title"
            value={values.title}
            readOnly={locked}
            onChange={(event) => edit({ title: event.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="card-description">Description</label>
          <textarea
            id="card-description"
            rows={6}
            value={values.description}
            readOnly={locked}
            onChange={(event) => edit({ description: event.target.value })}
          />
        </div>
        <div className="row">
          <div className="field">
            <label htmlFor="card-due">Due date</label>
            <input
              id="card-due"
              type="date"
              min="0001-01-01"
              max="9999-12-31"
              value={values.dueDate ?? ''}
              disabled={locked}
              onChange={(event) => edit({ dueDate: event.target.value || null })}
            />
          </div>
          <button type="button" disabled={locked || values.dueDate === null} onClick={() => edit({ dueDate: null })}>
            Clear date
          </button>
        </div>
        <div className="field">
          <label htmlFor="card-assignee">Assignee</label>
          <select
            id="card-assignee"
            value={values.assigneeId ?? ''}
            disabled={locked}
            onChange={(event) => edit({ assigneeId: event.target.value ? Number(event.target.value) : null })}
          >
            <option value="">Nobody</option>
            {props.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} ({member.email})
              </option>
            ))}
            {values.assigneeId !== null && !assigneeIsMember && (
              <option value={values.assigneeId}>No longer a member</option>
            )}
          </select>
        </div>
        {gone ? (
          <p role="alert" className="error">
            This card has been deleted.
          </p>
        ) : (
          error && (
            <p role="alert" className="error">
              {error}
            </p>
          )
        )}
        <div className="actions">
          <button disabled={!dirty || locked || gone}>{busy === 'saved' ? 'Saving…' : 'Save'}</button>
          <button type="button" onClick={close}>
            Close
          </button>
          <button type="button" className="delete" disabled={locked || gone} onClick={remove}>
            {busy === 'deleted' ? 'Deleting…' : 'Delete card'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
