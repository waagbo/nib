import { LIMITS, type BoardDetail, type User } from '../shared/types';
import { api } from './api';
import { navigate } from './router';
import type { Change } from './useBoard';
import { AddForm, Avatar, Modal } from './ui';

export function Members(props: { board: BoardDetail; user: User; change: Change; error: string; onClose: () => void }) {
  const { board, user, change } = props;
  const isOwner = board.ownerId === user.id;

  async function remove(member: User) {
    const leaving = member.id === user.id;
    const question = leaving ? `Leave the board "${board.name}"?` : `Remove ${member.name} from this board?`;
    if (!window.confirm(question)) return;
    const done = await change(() => api('DELETE', `/boards/${board.id}/members/${member.id}`));
    if (done && leaving) navigate('/', { replace: true });
  }

  return (
    <Modal label="Members" onClose={props.onClose}>
      <h2>Members</h2>
      <ul className="member-list">
        {board.members.map((member) => (
          <li key={member.id}>
            <Avatar user={member} />
            <span className="member-name">
              {member.name}
              <small>{member.email}</small>
            </span>
            {member.id === board.ownerId ? (
              <span className="hint">Owner</span>
            ) : isOwner || member.id === user.id ? (
              <button type="button" className="danger" onClick={() => remove(member)}>
                {member.id === user.id ? 'Leave' : 'Remove'}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <AddForm
        label="Email to invite"
        button="Invite"
        type="email"
        maxLength={LIMITS.email}
        onAdd={(email) => change(() => api('POST', `/boards/${board.id}/members`, { email }))}
      />
      {props.error && (
        <p className="error" role="alert">
          {props.error}
        </p>
      )}
      <div className="actions">
        <button type="button" onClick={props.onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
