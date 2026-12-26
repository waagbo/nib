import { useState, type FormEvent } from 'react';
import { LIMITS, type Card, type User } from '../shared/types';
import { api } from './api';
import type { Change } from './useBoard';
import { Modal } from './ui';

export function CardDialog(props: {
  card: Card;
  listName: string;
  members: User[];
  change: Change;
  error: string;
  onClose: () => void;
}) {
  // The card as it was when opened. Only what differs from it is sent.
  const [opened] = useState(props.card);
  const [title, setTitle] = useState(opened.title);
  const [description, setDescription] = useState(opened.description);
  const [dueDate, setDueDate] = useState(opened.dueDate ?? '');
  const [assigneeId, setAssigneeId] = useState(opened.assigneeId);
  const [busy, setBusy] = useState(false);

  async function save(event: FormEvent) {
    event.preventDefault();
    const changes: Partial<Card> = {};
    if (title.trim() !== opened.title) changes.title = title.trim();
    if (description !== opened.description) changes.description = description;
    if ((dueDate || null) !== opened.dueDate) changes.dueDate = dueDate || null;
    if (assigneeId !== opened.assigneeId) changes.assigneeId = assigneeId;
    if (Object.keys(changes).length === 0) return props.onClose();
    setBusy(true);
    if (await props.change(() => api('PATCH', `/cards/${opened.id}`, changes))) props.onClose();
    else setBusy(false);
  }

  async function remove() {
    if (!window.confirm(`Delete the card "${opened.title}"?`)) return;
    if (await props.change(() => api('DELETE', `/cards/${opened.id}`))) props.onClose();
  }

  return (
    <Modal label="Card" onClose={props.onClose}>
      <form onSubmit={save}>
        <p className="hint">In list {props.listName}</p>
        <label>
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={LIMITS.title} />
        </label>
        <label>
          Description
          <textarea
            rows={6}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={LIMITS.description}
          />
        </label>
        <div className="row">
          <label>
            Due date
            <input type="date" value={dueDate} min="1000-01-01" max="9999-12-31" onChange={(e) => setDueDate(e.target.value)} />
          </label>
          <label>
            Assigned to
            <select value={assigneeId ?? ''} onChange={(e) => setAssigneeId(e.target.value ? Number(e.target.value) : null)}>
              <option value="">No one</option>
              {props.members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {props.error && (
          <p className="error" role="alert">
            {props.error}
          </p>
        )}
        <div className="actions">
          <button type="button" className="danger" onClick={remove}>
            Delete card
          </button>
          <button type="button" onClick={props.onClose}>
            Cancel
          </button>
          <button type="submit" className="primary" disabled={busy}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}
