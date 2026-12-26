/** Who is on the board. The owner adds and removes the others, and they can leave. */
import { useState } from 'react';
import type { FullBoard, User } from '../shared/types.js';
import { AddForm } from './components.js';

interface Props {
  board: FullBoard;
  user: User;
  onAdd: (email: string) => Promise<void>;
  /** Ends the membership of `member`, who may be the user. Reports its own failures. */
  onRemove: (member: User) => Promise<void>;
}

export function Members({ board, user, onAdd, onRemove }: Props) {
  const [busy, setBusy] = useState(false);
  const isOwner = user.id === board.ownerId;

  async function end(member: User) {
    const question =
      member.id === user.id
        ? `Leave the board “${board.name}”? Only the owner can add you again.`
        : `Remove ${member.name} (${member.email}) from this board?`;
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      await onRemove(member);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="members" aria-labelledby="members-heading">
      <h2 id="members-heading">Members</h2>
      <ul>
        {board.members.map((member) => (
          <li key={member.id}>
            <span>{member.name}</span> <span className="email">{member.email}</span>
            {member.id === board.ownerId && <span className="role">Owner</span>}
            {isOwner && member.id !== board.ownerId && (
              <button type="button" disabled={busy} aria-label={`Remove ${member.name}`} onClick={() => void end(member)}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {isOwner ? (
        <AddForm type="email" label="Email of the new member" button="Add member" onAdd={onAdd} />
      ) : (
        <button type="button" disabled={busy} onClick={() => void end(user)}>
          Leave board
        </button>
      )}
    </section>
  );
}
