import type { FullBoard, User } from '../shared/types';
import { api } from './api';
import { InlineForm } from './InlineForm';
import type { BoardActions } from './useBoard';

type Props = { board: FullBoard; user: User; actions: BoardActions; hidden: boolean };

export function Members({ board, user, actions, hidden }: Props) {
  const { change, attempt, quit } = actions;
  const path = `/boards/${board.id}/members`;
  const owner = board.ownerId === user.id;

  return (
    <section className="members" aria-label="Members" hidden={hidden}>
      <ul>
        {board.members.map((member) => (
          <li key={member.id}>
            <span>
              <strong>{member.name}</strong> {member.email}
              {member.id === board.ownerId && ' (owner)'}
            </span>
            {owner && member.id !== board.ownerId && (
              <button aria-label={`Remove ${member.name}`} onClick={() => attempt(() => api('DELETE', `${path}/${member.id}`))}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {owner ? (
        <InlineForm label="Invite by email" button="Invite" type="email" onSubmit={(email) => change(() => api('POST', path, { email }))} />
      ) : (
        <button onClick={() => quit(() => api('DELETE', `${path}/${user.id}`))}>Leave board</button>
      )}
    </section>
  );
}
