import { useRef, useState, type FormEvent } from 'react';
import type { Card, FullBoard } from '../shared/types';
import { api, ApiError, message } from './api';
import { Modal } from './Modal';
import type { BoardActions } from './useBoard';
import { useUnsaved } from './unsaved';

type Fields = Pick<Card, 'title' | 'description' | 'dueDate' | 'assigneeId'>;

export function CardDialog({ cardId, board, actions, onClose }: { cardId: number; board: FullBoard; actions: BoardActions; onClose: () => void }) {
  const found = board.lists.flatMap((list) => list.cards).find((card) => card.id === cardId);
  // A card someone else deleted stays on the screen, with what was typed.
  const last = useRef(found!);
  if (found) last.current = found;
  const card = last.current;

  // Only what the user has edited. Everything else follows the card as others change it.
  const [draft, setDraft] = useState<Partial<Fields>>({});
  const typed = useRef(draft);
  typed.current = draft;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deleted = !found && !deleting;

  const shown: Fields = { ...card, ...draft };
  const differing = (from: Partial<Fields>) =>
    Object.fromEntries(Object.entries(from).filter(([key, value]) => value !== card[key as keyof Fields])) as Partial<Fields>;
  const changes = differing(draft);
  const dirty = Object.keys(changes).length > 0;
  useUnsaved(dirty ? [changes.title, changes.description].filter(Boolean).join(' / ') : null);

  const edit = <K extends keyof Fields>(key: K, value: Fields[K]) => setDraft((draft) => ({ ...draft, [key]: value }));
  const close = () => (!dirty || window.confirm('Close without saving your changes?')) && onClose();
  const report = (failure: unknown) => {
    // For a deleted card the notice below says it all.
    if (!(failure instanceof ApiError && failure.status === 404)) setError(message(failure));
  };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || deleted) return;
    if (!dirty) return onClose();
    const sent = changes;
    setBusy(true);
    setError('');
    try {
      await actions.change(() => api('PATCH', `/cards/${cardId}`, sent));
      // What was typed while saving is still to be saved.
      const rest = Object.fromEntries(
        Object.entries(typed.current).filter(([key, value]) => value !== sent[key as keyof Fields]),
      ) as Partial<Fields>;
      setDraft(rest);
      if (Object.keys(rest).length === 0) onClose();
    } catch (failure) {
      report(failure);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete the card “${card.title}”?`)) return;
    setDeleting(true);
    try {
      await actions.change(() => api('DELETE', `/cards/${cardId}`));
      onClose();
    } catch (failure) {
      setDeleting(false);
      report(failure);
    }
  }

  return (
    <Modal label="Card" onClose={close}>
      <form className="card-form" onSubmit={save} noValidate>
        <label>
          Title
          <input value={shown.title} onChange={(event) => edit('title', event.target.value)} />
        </label>
        <label>
          Description
          <textarea rows={8} value={shown.description} onChange={(event) => edit('description', event.target.value)} />
        </label>
        <label>
          Due date
          <input type="date" value={shown.dueDate ?? ''} onChange={(event) => edit('dueDate', event.target.value || null)} />
        </label>
        <label>
          Assigned to
          <select value={shown.assigneeId ?? ''} onChange={(event) => edit('assigneeId', Number(event.target.value) || null)}>
            <option value="">Nobody</option>
            {board.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </label>
        {deleted && <p role="alert">This card was deleted by someone else. Your text is still here, so you can copy it.</p>}
        {error && <p role="alert">{error}</p>}
        <div className="buttons">
          <button className="primary" disabled={busy || deleted}>Save</button>
          <button type="button" onClick={close}>Close</button>
          <button type="button" className="danger" onClick={remove} disabled={busy || deleted}>Delete card</button>
        </div>
      </form>
    </Modal>
  );
}
