import { useState } from 'react';
import { LIMITS, type BoardDetail, type User } from '../../shared/types';
import { api } from '../api';
import { notify } from '../notice';
import type { Outcome } from '../pages/useBoard';
import { AddForm } from './AddForm';
import styles from './Members.module.css';
import { Modal } from './Modal';

export function Members(props: {
  board: BoardDetail;
  user: User;
  change: (send: () => Promise<unknown>) => Promise<Outcome>;
  leave: (text: string) => void;
}) {
  const { board, user, change } = props;
  const [open, setOpen] = useState(false);
  const owner = board.ownerId === user.id;
  const path = `/boards/${board.id}/members`;

  const invite = async (email: string) =>
    (await change(async () => {
      const added = await api<User>('POST', path, { email });
      notify(`${added.name} is now a member.`);
    })) === 'done';

  const remove = async (member: User) => {
    if (!confirm(`Remove ${member.name} from this board? Their cards will have no assigned member.`)) return;
    await change(() => api('DELETE', `${path}/${member.id}`));
  };

  const leaveBoard = async () => {
    if (!confirm('Leave this board? Your cards will have no assigned member.')) return;
    await change(async () => {
      await api('DELETE', `${path}/${user.id}`);
      props.leave(`You left "${board.name}".`);
    });
  };

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Members ({board.members.length})
      </button>
      {open && (
        <Modal label="Members" onClose={() => setOpen(false)}>
          <h2>Members</h2>
          <ul className={styles.members}>
            {board.members.map((member) => (
              <li key={member.id}>
                <span>
                  <strong>{member.name}</strong>
                  {member.id === board.ownerId && <em> owner</em>}
                  <br />
                  <small>{member.email}</small>
                </span>
                {owner && member.id !== user.id && (
                  <button type="button" className="danger" onClick={() => remove(member)}>
                    Remove
                  </button>
                )}
              </li>
            ))}
          </ul>
          {owner && (
            <AddForm label="Email of the person to invite" button="Invite" type="email" maxLength={LIMITS.email} onAdd={invite} />
          )}
          <div className={styles.actions}>
            {!owner && (
              <button type="button" className="danger" onClick={leaveBoard}>
                Leave board
              </button>
            )}
            <button type="button" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
