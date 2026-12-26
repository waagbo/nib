import { useState } from 'react';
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
  // Those being removed, so that one is not asked for twice.
  const [going, setGoing] = useState<number[]>([]);
  const owner = me.id === board.ownerId;

  async function take(userId: number, away: () => Promise<unknown>) {
    setGoing((ids) => [...ids, userId]);
    await away();
    setGoing((ids) => ids.filter((id) => id !== userId));
  }

  return (
    <section className={styles.members} aria-label="Members">
      <ul className={styles.people}>
        {board.members.map((member) => (
          <li key={member.id} className={styles.person}>
            <span className={styles.name}>{member.name}</span>
            <span className={styles.email}>{member.email}</span>
            {member.id === board.ownerId && <span className={styles.owner}>Owner</span>}
            {owner && member.id !== board.ownerId && (
              <button
                className={styles.action}
                aria-label={`Remove ${member.name} (${member.email})`}
                disabled={going.includes(member.id)}
                onClick={() => take(member.id, () => onRemove(member.id))}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {owner ? (
        <div className={styles.invite}>
          <AddForm label="Email to invite" button="Invite" onAdd={onInvite} />
        </div>
      ) : (
        <button className={styles.action} disabled={going.includes(me.id)} onClick={() => take(me.id, onLeave)}>
          Leave board
        </button>
      )}
    </section>
  );
}
