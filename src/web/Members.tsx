import { useState } from 'react';
import { ApiError } from './api.ts';
import styles from './Members.module.css';
import { nameAmong, nameAndEmail } from './names.ts';
import type { User } from './types.ts';
import { AddForm } from './ui.tsx';

interface Props {
  boardName: string;
  members: User[];
  ownerId: number;
  userId: number;
  invite: (email: string) => Promise<void>;
  remove: (member: User) => Promise<void>;
  leave: () => Promise<void>;
}

/** Who is on the board. The owner invites and removes; anyone else may leave. */
export function Members({ boardName, members, ownerId, userId, invite, remove, leave }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function confirmAndRun(question: string, act: () => Promise<void>) {
    if (!window.confirm(question)) return;
    setBusy(true);
    setError('');
    try {
      await act();
    } catch (failure) {
      // What is not there any more is told by whoever reloads the board.
      if (!(failure instanceof ApiError && failure.status === 404)) setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const owner = userId === ownerId;
  return (
    <section className={styles.members} aria-label="Members">
      <p className={styles.label}>Members</p>
      <ul>
        {members.map((member) => (
          <li key={member.id}>
            <span>
              {member.name} <span className={styles.note}>{member.email}</span>
              {member.id === ownerId && <span className={styles.note}> (owner)</span>}
            </span>
            {owner && member.id !== ownerId && (
              <button
                type="button"
                aria-label={`Remove ${nameAmong(member, members)}`}
                disabled={busy}
                onClick={() =>
                  confirmAndRun(
                    `Remove ${nameAndEmail(member)} from the board “${boardName}”? Their cards become unassigned.`,
                    () => remove(member),
                  )
                }
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {owner ? (
        <AddForm label="Email to invite" button="Invite" add={invite} email />
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() =>
            confirmAndRun(
              `Leave the board “${boardName}”? Your cards on it become unassigned, and only the owner can invite you again.`,
              leave,
            )
          }
        >
          Leave board
        </button>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </section>
  );
}
