import type { User } from "../../shared/types.js";
import { AddForm } from "../AddForm.js";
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
  return (
    <section className="members" aria-label="Members">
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
          path={`/api/boards/${boardId}/members`}
          field="email"
          scope={{ boardId, what: "The board" }}
          onSaved={onInvited}
          onUnsure={onUnsure}
        />
      )}
    </section>
  );
}
