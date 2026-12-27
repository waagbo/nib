import { useEffect, useState } from "react";
import type { User } from "../../shared/types.js";
import { AddForm } from "../AddForm.js";
import { useTyped } from "../drafts.js";
import { memberLabel } from "../memberLabel.js";

interface Props {
  boardId: number;
  members: User[];
  ownerId: number;
  /** Whether the viewer is the owner, who alone invites and removes. */
  owned: boolean;
  /** Those whose removal is waiting or under way. */
  removing: number[];
  onInvited: (user: User) => void;
  onRemove: (user: User) => void;
  onUnsure: () => void;
}

export function Members({ boardId, members, ownerId, owned, removing, onInvited, onRemove, onUnsure }: Props) {
  const invitePath = `/api/boards/${boardId}/members`;
  // A phone, or a narrow window, folds the panel away behind a button, to keep
  // the lists in view. It starts open when an email is waiting in it, and opens
  // when an invite fails. The user can still fold it at any time.
  const invite = useTyped(invitePath);
  const [open, setOpen] = useState(() => invite.value.trim() !== "");
  useEffect(() => {
    if (invite.error) setOpen(true);
  }, [invite.error]);

  return (
    <section className={open ? "members" : "members folded"} aria-label="Members">
      <button className="members-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        Members
      </button>
      <h2>Members</h2>
      <ul>
        {members.map((member) => (
          <li key={member.id}>
            <span>
              <strong>{member.name}</strong> <span className="email">{member.email}</span>
              {member.id === ownerId && " · Owner"}
            </span>
            {removing.includes(member.id) && <span role="status">Removing…</span>}
            {owned && member.id !== ownerId && (
              <button
                aria-label={`Remove ${memberLabel(member, members)}`}
                disabled={removing.includes(member.id)}
                onClick={() => onRemove(member)}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {owned && (
        <AddForm
          label="Invite by email"
          button="Invite"
          path={invitePath}
          field="email"
          scope={{ boardId, what: "The board" }}
          onSaved={onInvited}
          onUnsure={onUnsure}
        />
      )}
    </section>
  );
}
