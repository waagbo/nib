import { useState } from 'react';
import type { FullBoard, InviteBody, User } from '../shared/api';
import { AddForm } from './AddForm';
import { api, ApiError, deleteIfPresent, messageOf } from './api';
import styles from './BoardPage.module.css';
import { inOrder } from './queue';
import { navigate } from './router';

interface MembersProps {
  board: FullBoard;
  /** The user who is logged in. */
  user: User;
  /** Loads the board again, after a change of the members. */
  onChange: () => Promise<void>;
}

/** The members of the board. The owner can invite and remove, and a different member can leave. */
export function Members({ board, user, onChange }: MembersProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isOwner = board.ownerId === user.id;

  /**
   * Asks for confirmation, ends the membership of this member, and then does the
   * next step, such as a new load of the board.
   */
  async function endMembership(member: User, question: string, next: () => unknown) {
    if (!window.confirm(question)) return;
    setBusy(true);
    setError('');
    try {
      // In order, so that a leave does not overtake a card move, which the server would then refuse.
      await inOrder(() => deleteIfPresent(`/api/boards/${board.id}/members/${member.id}`));
      await next();
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }

  const remove = (member: User) =>
    endMembership(member, `Remove ${member.name} from the board? Their cards will have no assigned member.`, onChange);
  const leave = () =>
    endMembership(user, `Leave the board "${board.name}"? Your cards will have no assigned member.`, () => navigate('/'));

  return (
    <section className={styles.members} aria-label="Members">
      <h2>Members</h2>
      <ul>
        {board.members.map((member) => (
          <li key={member.id}>
            <span>
              {member.name} ({member.email}){member.id === board.ownerId && ', owner'}
            </span>
            {isOwner && member.id !== user.id && (
              <button
                type="button"
                data-danger
                disabled={busy}
                aria-label={`Remove ${member.name}`}
                onClick={() => remove(member)}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {isOwner ? (
        <AddForm
          label="Email"
          type="email"
          button="Invite"
          onAdd={async (email) => {
            const body: InviteBody = { email };
            try {
              await api('POST', `/api/boards/${board.id}/members`, body);
            } catch (e) {
              // With 409, the list on this page is old. A failed load must not hide the reason.
              if (e instanceof ApiError && e.status === 409) await onChange().catch(() => {});
              throw e;
            }
            await onChange();
          }}
        />
      ) : (
        <button type="button" data-danger disabled={busy} onClick={leave}>
          Leave board
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
