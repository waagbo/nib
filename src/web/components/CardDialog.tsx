import { useEffect, useState, type FormEvent } from 'react';
import { LIMITS, type Card, type User } from '../../shared/types';
import { api } from '../api';
import { confirmDiscard, setUnsaved } from '../router';
import type { Change } from '../useBoard';
import { Modal } from './Modal';

interface Props {
  card: Card;
  members: User[];
  change: (change: Change) => Promise<string | null>;
  onClose: () => void;
}

const FIELDS = ['title', 'description', 'dueDate', 'assigneeId'] as const;

export function CardDialog({ card, members, change, onClose }: Props) {
  // What the card said when it was opened. Only what differs from this is sent.
  const [opened] = useState(card);
  const [draft, setDraft] = useState(card);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Someone who has left the board is no longer assigned, whoever picked them.
  const present = (id: number | null) => (members.some((m) => m.id === id) ? id : null);
  const edited = { ...draft, assigneeId: present(draft.assigneeId) };
  const before = { ...opened, assigneeId: present(opened.assigneeId) };
  const changed = FIELDS.filter((field) => edited[field] !== before[field]);
  const dirty = changed.length > 0;

  useEffect(() => {
    setUnsaved(dirty);
    return () => setUnsaved(false);
  }, [dirty]);

  const set = (part: Partial<Card>) => setDraft((current) => ({ ...current, ...part }));

  function close() {
    if (confirmDiscard()) onClose();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!dirty) return onClose();
    setBusy(true);
    setError('');
    const body = Object.fromEntries(changed.map((field) => [field, edited[field]]));
    const problem = await change({ request: () => api('PATCH', `/cards/${card.id}`, body) });
    setBusy(false);
    if (problem) setError(problem);
    else onClose();
  }

  async function remove() {
    if (!window.confirm(`Delete the card "${opened.title}"?`)) return;
    setBusy(true);
    const problem = await change({ request: () => api('DELETE', `/cards/${card.id}`) });
    setBusy(false);
    if (problem) setError(problem);
    else onClose();
  }

  return (
    <Modal label="Card" onDismiss={close}>
      <form className="stack" onSubmit={save}>
        <label>
          Title
          <input
            required
            maxLength={LIMITS.title}
            value={draft.title}
            onChange={(e) => set({ title: e.target.value })}
          />
        </label>
        <label>
          Description
          <textarea
            rows={6}
            maxLength={LIMITS.description}
            value={draft.description}
            onChange={(e) => set({ description: e.target.value })}
          />
        </label>
        <label>
          Due date
          <input
            type="date"
            value={draft.dueDate ?? ''}
            onChange={(e) => set({ dueDate: e.target.value || null })}
          />
        </label>
        <label>
          Assigned to
          <select
            value={edited.assigneeId ?? ''}
            onChange={(e) => set({ assigneeId: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">Nobody</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} ({member.email})
              </option>
            ))}
          </select>
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="row">
          <button className="primary" disabled={busy}>Save</button>
          <button type="button" onClick={close}>Close</button>
          <span className="spacer" />
          <button type="button" className="danger" disabled={busy} onClick={remove}>
            Delete card
          </button>
        </div>
      </form>
    </Modal>
  );
}
