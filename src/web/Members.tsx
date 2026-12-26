import { useState, type FormEvent } from "react";
import type { BoardDetails, User } from "./api.js";

interface Props {
  board: BoardDetails;
  user: User;
  busy: boolean;
  /** Answers whether the User was invited. */
  onInvite: (email: string) => Promise<boolean>;
  onRemove: (member: User) => void;
  onLeave: () => void;
}

/** Who is on the Board, and the changes to that which this User may make. */
export function Members({ board, user, busy, onInvite, onRemove, onLeave }: Props) {
  const [email, setEmail] = useState("");
  const isOwner = board.ownerId === user.id;

  async function invite(event: FormEvent) {
    event.preventDefault();
    // A refused email stays, to be corrected.
    if (await onInvite(email)) setEmail("");
  }

  return (
    <section className="members panel" aria-labelledby="members-heading">
      <h2 id="members-heading">Members</h2>
      <ul>
        {board.members.map((member) => (
          <li key={member.id}>
            <span className="member">
              <span>
                {member.name}
                {member.id === user.id && " (you)"}
                {member.id === board.ownerId && <span className="badge">Owner</span>}
              </span>
              {/* Two people can have the same name. */}
              <small>{member.email}</small>
            </span>
            {isOwner && member.id !== user.id && (
              <button className="secondary" disabled={busy} onClick={() => onRemove(member)} aria-label={`Remove ${member.name}`}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {isOwner ? (
        <form onSubmit={invite} noValidate>
          <label>
            Invite by email
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoCapitalize="none" />
          </label>
          <button type="submit" disabled={busy}>
            Invite
          </button>
        </form>
      ) : (
        <button className="secondary" disabled={busy} onClick={onLeave}>
          Leave board
        </button>
      )}
    </section>
  );
}
