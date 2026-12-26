import { useState } from 'react';
import { showError, type FullBoard, type User } from './api.ts';
import { memberName } from './memberName.ts';
import { NewItem } from './NewItem.tsx';

/** The Members of a Board. The Owner invites and removes people, and each other Member can leave. */
export function Members(props: {
  board: FullBoard;
  user: User;
  onInvite: (email: string) => Promise<void>;
  onRemove: (member: User) => Promise<void>;
  onError: (error: unknown) => void;
}) {
  const { board, user } = props;
  const isOwner = board.ownerId === user.id;
  const [error, setError] = useState('');
  // A second click must not send a second removal, which the server would refuse.
  const [removing, setRemoving] = useState(false);

  async function run(change: () => Promise<void>) {
    setError('');
    try {
      await change();
    } catch (e) {
      showError(e, props.onError, setError);
      throw e;
    }
  }
  /** For a button, where the error on the screen is the whole answer. */
  function remove(member: User) {
    const question = member.id === user.id
      ? `Leave the board "${board.name}"? Your cards on it will have no assignee.`
      : `Remove ${memberName(member, board.members)} from the board? Their cards will have no assignee.`;
    if (!confirm(question)) return;
    setRemoving(true);
    void run(() => props.onRemove(member)).catch(() => {}).finally(() => setRemoving(false));
  }

  return (
    <section className="members" aria-label="Members">
      <h2>Members</h2>
      <ul>
        {board.members.map((member) => (
          <li key={member.id}>
            {member.name} <span>{member.email}{member.id === board.ownerId && ' · Owner'}</span>
            {isOwner && member.id !== user.id && (
              <button type="button" className="link danger" aria-label={`Remove ${memberName(member, board.members)}`}
                disabled={removing} onClick={() => remove(member)}>Remove</button>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert">{error}</p>}
      {isOwner
        ? <NewItem label="Invite by email" button="Invite" maxLength={254} inputMode="email"
            onAdd={(email) => run(() => props.onInvite(email.trim()))} />
        : <button type="button" className="link danger" disabled={removing} onClick={() => remove(user)}>Leave board</button>}
    </section>
  );
}
