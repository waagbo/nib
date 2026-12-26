import { AddForm } from './AddForm'
import { api, type Board, type User } from './api'
import styles from './MembersDialog.module.css'
import { Modal } from './Modal'
import type { Change } from './useBoard'

type Props = {
  board: Board
  user: User
  change: Change
  error: string
  onLeave: () => void
  onClose: () => void
}

export function MembersDialog({ board, user, change, error, onLeave, onClose }: Props) {
  const owner = board.ownerId === user.id

  function remove(member: User) {
    if (confirm(`Remove ${member.name} from the board? Cards assigned to them will have nobody.`)) {
      change(() => api('DELETE', `/api/boards/${board.id}/members/${member.id}`))
    }
  }

  return (
    <Modal label="Members" onDismiss={onClose}>
      <div className={styles.body}>
        <h2>Members</h2>
        <ul className={styles.members}>
          {board.members.map((member) => (
            <li key={member.id}>
              <span className={styles.who}>
                <strong>{member.name}</strong>
                {member.id === board.ownerId && ' (owner)'}
                <br />
                {member.email}
              </span>
              {owner && member.id !== user.id && (
                <button type="button" className="danger" aria-label={`Remove ${member.name}`} onClick={() => remove(member)}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
        {error && <p role="alert">{error}</p>}
        {owner && (
          <AddForm
            label="Email to invite"
            button="Invite"
            maxLength={254}
            onAdd={(email) => change(() => api('POST', `/api/boards/${board.id}/members`, { email }))}
          />
        )}
        <div className={styles.buttons}>
          <button type="button" onClick={onClose}>
            Close
          </button>
          {!owner && (
            <button type="button" className="danger" onClick={onLeave}>
              Leave board
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
