import { useState } from 'react';
import { MAX_LENGTH } from '../shared/limits.js';
import type { BoardContents, User } from '../shared/types.js';
import { AddForm } from './AddForm.js';
import styles from './Members.module.css';

interface Props {
  board: BoardContents;
  me: User;
  onInvite: (email: string) => Promise<boolean>;
  onRemove: (userId: number) => Promise<unknown>;
  onLeave: () => Promise<unknown>;
}

/** Who is on the board. The owner invites and removes; anyone else may leave. */
export function Members({ board, me, onInvite, onRemove, onLeave }: Props) {
  // So that nobody is asked to be removed twice.
  const [beingRemoved, setBeingRemoved] = useState<number[]>([]);
  const iAmOwner = me.id === board.ownerId;

  async function whileRemoving(userId: number, send: () => Promise<unknown>) {
    setBeingRemoved((ids) => [...ids, userId]);
    await send();
    setBeingRemoved((ids) => ids.filter((id) => id !== userId));
  }

  return (
    <section className={styles.members} aria-label="Members">
      <ul className={styles.people}>
        {board.members.map((member) => (
          <li key={member.id} className={styles.person}>
            <span className={styles.name}>{member.name}</span>
            <span className={styles.email}>{member.email}</span>
            {member.id === board.ownerId && <span className={styles.owner}>Owner</span>}
            {iAmOwner && member.id !== board.ownerId && (
              <button
                className={styles.action}
                aria-label={`Remove ${member.name} (${member.email})`}
                disabled={beingRemoved.includes(member.id)}
                onClick={() => whileRemoving(member.id, () => onRemove(member.id))}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {iAmOwner ? (
        <div className={styles.invite}>
          <AddForm label="Email to invite" button="Invite" maxLength={MAX_LENGTH.email} onAdd={onInvite} />
        </div>
      ) : (
        <button className={styles.action} disabled={beingRemoved.includes(me.id)} onClick={() => whileRemoving(me.id, onLeave)}>
          Leave board
        </button>
      )}
    </section>
  );
}
