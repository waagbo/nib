import { useState, type FormEvent } from 'react';
import { LIMITS, type Card, type User } from '../../shared/types';
import { request } from '../api';
import { today } from '../dates';
import type { Mutate } from '../useBoard';
import { Modal } from './common';

export function CardModal(props: {
  card: Card;
  listName: string;
  members: User[];
  mutate: Mutate;
  error: string;
  onClose: () => void;
}) {
  const { card, mutate } = props;
  // What the form started from, so that only fields edited here are sent.
  const [initial] = useState(() => ({
    title: card.title,
    description: card.description,
    dueDate: card.dueDate ?? '',
    assigneeId: card.assigneeId,
  }));
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);

  const changes = Object.fromEntries(
    Object.entries(form).filter(([key, value]) => value !== initial[key as keyof typeof initial]),
  );
  const dirty = Object.keys(changes).length > 0;

  const close = () => {
    if (!dirty || confirm('Discard your changes to this card?')) props.onClose();
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!dirty) return props.onClose();
    setBusy(true);
    const body = 'dueDate' in changes ? { ...changes, dueDate: form.dueDate || null } : changes;
    if (await mutate(() => request('PATCH', `/cards/${card.id}`, body))) props.onClose();
    else setBusy(false);
  };

  const remove = async () => {
    if (!confirm(`Delete the card "${card.title}"?`)) return;
    setBusy(true);
    if (await mutate(() => request('DELETE', `/cards/${card.id}`))) props.onClose();
    else setBusy(false);
  };

  return (
    <Modal title="Card" onClose={close}>
      <p className="muted in-list">In list “{props.listName}”</p>
      <form onSubmit={save}>
        <label>
          Title
          <input
            required
            pattern=".*\S.*"
            maxLength={LIMITS.cardTitle}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
        </label>
        <label>
          Description
          <textarea
            rows={6}
            maxLength={LIMITS.description}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </label>
        <div className="fields">
          <label>
            Due date
            <input
              type="date"
              min="1900-01-01"
              max="9999-12-31"
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
            />
            {form.dueDate && form.dueDate < today() && <small className="error">This date has passed.</small>}
          </label>
          <label>
            Assigned to
            <select
              value={form.assigneeId ?? ''}
              onChange={(e) => setForm({ ...form, assigneeId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">Nobody</option>
              {props.members.map((member) => (
                <option key={member.id} value={member.id}>{member.name}</option>
              ))}
            </select>
          </label>
        </div>
        {props.error && <p className="error" role="alert">{props.error}</p>}
        <div className="row">
          <button className="button primary" disabled={busy}>Save</button>
          <button type="button" className="button ghost" onClick={close}>Cancel</button>
          <span className="spacer" />
          <button type="button" className="button ghost danger" disabled={busy} onClick={remove}>Delete card</button>
        </div>
      </form>
    </Modal>
  );
}
