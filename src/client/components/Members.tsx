import { useState } from 'react';
import { LIMITS, type BoardDetail, type User } from '../../shared/types';
import { messageOf, request } from '../api';
import { navigate } from '../router';
import type { Mutate } from '../useBoard';
import { AddForm, Avatar, Modal } from './common';

export function Members(props: { board: BoardDetail; user: User; mutate: Mutate; onClose: () => void }) {
  const { board, user, mutate } = props;
  const [error, setError] = useState('');
  const owner = board.ownerId === user.id;

  const run = (send: () => Promise<unknown>) => {
    setError('');
    return mutate(async () => {
      try {
        await send();
      } catch (err) {
        setError(messageOf(err));
        throw err;
      }
    });
  };

  const remove = async (member: User) => {
    const self = member.id === user.id;
    const question = self
      ? `Leave the board "${board.name}"?`
      : `Remove ${member.name} from this board? Cards assigned to them become unassigned.`;
    if (!confirm(question)) return;
    let removed = false;
    await run(async () => {
      await request('DELETE', `/boards/${board.id}/members/${member.id}`);
      removed = true;
    });
    if (removed && self) navigate('/');
  };

  return (
    <Modal title="Members" onClose={props.onClose}>
      <ul className="members">
        {board.members.map((member) => (
          <li key={member.id}>
            <Avatar user={member} />
            <span className="who">
              <strong>{member.name}</strong>
              <small className="muted">{member.email}</small>
            </span>
            {member.id === board.ownerId ? (
              <span className="tag">Owner</span>
            ) : (
              (owner || member.id === user.id) && (
                <button className="button ghost danger" onClick={() => remove(member)}>
                  {member.id === user.id ? 'Leave' : 'Remove'}
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
      {owner ? (
        <AddForm
          type="email"
          label="Email they signed up with"
          button="Invite"
          maxLength={LIMITS.email}
          onAdd={(email) => run(() => request('POST', `/boards/${board.id}/members`, { email }))}
        />
      ) : (
        <p className="muted">Only the owner can invite people.</p>
      )}
    </Modal>
  );
}
