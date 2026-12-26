import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { LIMITS, type Card, type User } from '../../shared/types';
import { api } from '../api';
import type { Outcome } from '../pages/useBoard';
import { guardLeaving } from '../router';
import styles from './CardDialog.module.css';
import { Modal } from './Modal';

const DISCARD = 'Discard your unsaved changes to this card?';

export function CardDialog(props: {
  /** The card as it was when opened. Only what differs from this is saved. */
  card: Card;
  members: User[];
  change: (send: () => Promise<unknown>) => Promise<Outcome>;
  onClose: () => void;
}) {
  const { card, members, change, onClose } = props;
  const [title, setTitle] = useState(card.title);
  const [description, setDescription] = useState(card.description);
  const [dueDate, setDueDate] = useState(card.dueDate ?? '');
  const [chosen, setChosen] = useState(card.assigneeId);
  const [busy, setBusy] = useState(false);

  // Someone who has left the board can no longer be assigned.
  const assigneeId = members.some((member) => member.id === chosen) ? chosen : null;
  const wasAssigned = members.some((member) => member.id === card.assigneeId) ? card.assigneeId : null;

  const changes = {
    ...(title !== card.title && { title }),
    ...(description !== card.description && { description }),
    ...(dueDate !== (card.dueDate ?? '') && { dueDate: dueDate || null }),
    ...(assigneeId !== wasAssigned && { assigneeId }),
  };
  const dirty = Object.keys(changes).length > 0;

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    const release = guardLeaving(() => {
      const discard = confirm(DISCARD);
      if (discard) onClose();
      return discard;
    });
    return () => {
      window.removeEventListener('beforeunload', warn);
      release();
    };
  }, [dirty, onClose]);

  const close = useCallback(() => {
    if (!dirty || confirm(DISCARD)) onClose();
  }, [dirty, onClose]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!dirty) return onClose();
    setBusy(true);
    const outcome = await change(() => api('PATCH', `/cards/${card.id}`, changes));
    if (outcome === 'failed') setBusy(false);
    else onClose();
  };

  const remove = async () => {
    if (!confirm(`Delete the card "${card.title}"? This cannot be undone.`)) return;
    setBusy(true);
    const outcome = await change(() => api('DELETE', `/cards/${card.id}`));
    if (outcome === 'failed') setBusy(false);
    else onClose();
  };

  return (
    // While saving, Escape does nothing, as the buttons do: the save closes the
    // dialog, and must not find another card's dialog in its place.
    <Modal label="Card" onClose={busy ? undefined : close}>
      <form onSubmit={save}>
        <fieldset className={styles.fields} disabled={busy}>
          <label>
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={LIMITS.cardTitle} required />
          </label>
          <label>
            Description
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              maxLength={LIMITS.description}
              rows={6}
            />
          </label>
          <div className={styles.row}>
            <label>
              Due date
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} max="9999-12-31" />
            </label>
            <label>
              Assigned to
              <select value={assigneeId ?? ''} onChange={(e) => setChosen(e.target.value ? Number(e.target.value) : null)}>
                <option value="">Nobody</option>
                {members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className={styles.actions}>
            <button type="button" className="danger" onClick={remove}>
              Delete card
            </button>
            <span />
            <button type="button" onClick={close}>
              Close
            </button>
            <button className="primary">Save</button>
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
