import { useState, type FormEvent } from 'react';
import { LIMITS, type FullBoard, type User } from '../../shared/types';
import { api } from '../api';
import type { Change } from '../useBoard';
import { Modal } from './Modal';
import styles from './MembersDialog.module.css';

interface Props {
  board: FullBoard;
  user: User;
  change: (change: Change) => Promise<string | null>;
  onClose: () => void;
  onLeft: () => void;
}

export function MembersDialog({ board, user, change, onClose, onLeft }: Props) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const owner = board.ownerId === user.id;

  async function invite(event: FormEvent) {
    event.preventDefault();
    setError('');
    const problem = await change({
      request: () => api('POST', `/boards/${board.id}/members`, { email }),
    });
    if (problem) setError(problem);
    else setEmail('');
  }

  async function remove(member: User) {
    if (!window.confirm(`Remove ${member.name} from the board?`)) return;
    setError('');
    const problem = await change({
      request: () => api('DELETE', `/boards/${board.id}/members/${member.id}`),
    });
    if (problem) setError(problem);
  }

  async function leave() {
    if (!window.confirm(`Leave the board "${board.name}"?`)) return;
    try {
      await api('DELETE', `/boards/${board.id}/members/${user.id}`);
      onLeft();
    } catch (failure) {
      const problem = await change({ request: () => Promise.reject(failure) });
      if (problem) setError(problem);
    }
  }

  return (
    <Modal label="Members" onDismiss={onClose}>
      <div className="stack">
        <h2>Members</h2>
        <ul className={styles.members}>
          {board.members.map((member) => (
            <li key={member.id}>
              <span className={styles.who}>
                <strong>{member.name}</strong>
                {member.id === board.ownerId && ' (owner)'}
                <br />
                {member.email}
              </span>
              {owner && member.id !== board.ownerId && (
                <button className="danger" onClick={() => remove(member)}>
                  Remove
                </button>
              )}
              {!owner && member.id === user.id && (
                <button className="danger" onClick={leave}>
                  Leave board
                </button>
              )}
            </li>
          ))}
        </ul>
        {owner && (
          <form className="stack" onSubmit={invite}>
            <label>
              Invite by email
              <input
                type="email"
                required
                maxLength={LIMITS.email}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <button className="primary">Invite</button>
          </form>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <button onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
