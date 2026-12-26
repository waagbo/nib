import { useState } from 'react';
import type { User } from '../../shared/api';
import { AddForm } from '../AddForm';
import { message } from '../api';
import styles from './Members.module.css';

interface Props {
  members: User[];
  ownerId: string;
  /** Who is looking: the owner invites and removes, the others can leave. */
  userId: string;
  onInvite: (email: string) => Promise<void>;
  onRemove: (memberId: string) => Promise<void>;
  onLeave: () => Promise<void>;
}

export function Members({ members, ownerId, userId, onInvite, onRemove, onLeave }: Props) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const owns = userId === ownerId;

  async function attempt(what: () => Promise<void>, failed: string) {
    setBusy(true);
    setError('');
    try {
      await what();
    } catch (failure) {
      setError(`${failed}: ${message(failure)}`);
    } finally {
      setBusy(false);
    }
  }

  function remove(member: User) {
    if (!window.confirm(`Remove ${member.name} from this board? Cards assigned to them become unassigned.`)) return;
    void attempt(() => onRemove(member.id), `Could not remove ${member.name}`);
  }

  function leave() {
    if (!window.confirm('Leave this board? Cards assigned to you become unassigned, and only the owner can invite you back.')) return;
    void attempt(onLeave, 'You have not left the board');
  }

  return (
    <section className={styles.members} aria-label="Members">
      <ul className={styles.list}>
        {members.map((member) => (
          <li key={member.id} className={styles.member}>
            <span>{member.name}</span>
            <span className={styles.detail}>{member.email}</span>
            {member.id === ownerId && <span className={styles.detail}>Owner</span>}
            {owns && member.id !== ownerId && (
              <button
                aria-label={`Remove ${member.name}`}
                disabled={busy}
                onClick={() => remove(member)}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {owns ? (
        <div className={styles.invite}>
          <AddForm label="Invite by email" button="Invite" inputMode="email" onAdd={onInvite} />
        </div>
      ) : (
        <button disabled={busy} onClick={leave}>
          Leave board
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
