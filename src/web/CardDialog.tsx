import { useEffect, useRef, useState, type FormEvent } from 'react';
import { showError, type Card, type CardChanges, type User } from './api.ts';
import { memberName } from './memberName.ts';

/** A Card on top of the Board, with each of its fields. */
export function CardDialog(props: {
  /** The Card as it was when the User opened it. */
  card: Card;
  members: User[];
  onSave: (changes: CardChanges) => Promise<void>;
  onDelete: () => Promise<void>;
  onClose: () => void;
  onError: (error: unknown) => void;
}) {
  const { card } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  const openedDueDate = card.dueDate ?? '';
  const [dueDate, setDueDate] = useState(openedDueDate);
  const [assigneeId, setAssigneeId] = useState(card.assigneeId);
  // A chosen person can stop being a Member while the Card is open. Then that choice does not count.
  const stillMember = assigneeId === null || props.members.some((member) => member.id === assigneeId);
  const chosen = stillMember ? assigneeId : card.assigneeId;
  // The Assignee at the time of opening can also be gone. Then the list shows none.
  const shown = props.members.some((member) => member.id === chosen) ? chosen : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dialog.current!.open) dialog.current!.showModal();
  }, []);

  // close() gives the focus back to the Card on the Board.
  const close = () => dialog.current?.close();

  async function run(change: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await change();
      close();
    } catch (e) {
      showError(e, props.onError, setError);
      setBusy(false);
    }
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!title.trim()) return setError('The title cannot be blank.');
    // Only the changed fields, so that the save does not undo a change of a different Member.
    const changes: CardChanges = {};
    if (title !== card.title) changes.title = title;
    if (description !== card.description) changes.description = description;
    if (dueDate !== openedDueDate) changes.dueDate = dueDate || null;
    if (chosen !== card.assigneeId) changes.assigneeId = chosen;
    if (Object.keys(changes).length === 0) return close();
    void run(() => props.onSave(changes));
  }

  return (
    <dialog ref={dialog} className="card-dialog" aria-label="Card" onClose={props.onClose}
      onCancel={(e) => { if (busy) e.preventDefault(); }}>
      <form onSubmit={save}>
        <label>
          Title
          <input maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Description
          <textarea rows={8} maxLength={10000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </label>
        <label>
          Due date
          <input type="date" min="0001-01-01" max="9999-12-31" value={dueDate}
            onChange={(e) => setDueDate(e.target.value)} />
        </label>
        <label>
          Assignee
          <select value={shown ?? ''}
            onChange={(e) => setAssigneeId(e.target.value ? Number(e.target.value) : null)}>
            <option value="">No assignee</option>
            {props.members.map((member) => (
              <option key={member.id} value={member.id}>
                {memberName(member, props.members)}
              </option>
            ))}
          </select>
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="link danger" disabled={busy} onClick={() => {
              if (confirm(`Delete the card "${card.title}"?`)) void run(props.onDelete);
            }}>
            Delete card
          </button>
          <button type="button" className="link" disabled={busy} onClick={close}>Cancel</button>
          <button type="submit" disabled={busy}>Save</button>
        </div>
      </form>
    </dialog>
  );
}
