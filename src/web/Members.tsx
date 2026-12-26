import type { FormEvent } from 'react'
import { useNavigate } from 'react-router'
import type { BoardContents, User } from '../shared/api'
import { api } from './api'
import { useChange } from './useChange'

interface Props {
  path: string
  board: BoardContents
  user: User
  onMembers: (update: (members: User[]) => User[]) => void
  reloadOrLeave: () => Promise<boolean>
  saving: Parameters<typeof useChange>[1]
}

export function Members({ path, board, user, onMembers, reloadOrLeave, saving }: Props) {
  const navigate = useNavigate()
  const { change, busy, error } = useChange(reloadOrLeave, saving)
  const isOwner = board.ownerId === user.id

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const email = String(new FormData(form).get('email') ?? '')
    await change(async () => {
      const invited = await api<User>('POST', `${path}/members`, { email })
      onMembers((members) => [...members, invited].sort((a, b) => a.name.localeCompare(b.name)))
      form.reset()
    })
  }

  async function remove(userId: number) {
    await change(async () => {
      await api('DELETE', `${path}/members/${userId}`)
      onMembers((members) => members.filter((member) => member.id !== userId))
    })
  }

  async function leave() {
    await change(async () => {
      await api('DELETE', `${path}/members/${user.id}`)
      await navigate('/', { replace: true })
    })
  }

  return (
    <section className="members">
      <h2 id="members">Members</h2>
      <ul aria-labelledby="members">
        {board.members.map((member) => (
          <li key={member.id}>
            <span className="person">
              <strong>{member.name}</strong> <span className="email">{member.email}</span>
            </span>
            {member.id === board.ownerId && <span className="owner">Owner</span>}
            {isOwner && member.id !== user.id && (
              <button
                type="button"
                className="danger"
                aria-label={`Remove ${member.name}`}
                disabled={busy}
                onClick={() => remove(member.id)}
              >
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {isOwner ? (
        // The server checks the email, so that every error reads the same way.
        <form onSubmit={invite} noValidate>
          <label>
            Email
            <input name="email" type="email" autoComplete="off" />
          </label>
          <button className="primary" disabled={busy}>
            Invite
          </button>
        </form>
      ) : (
        <button type="button" className="danger" disabled={busy} onClick={leave}>
          Leave board
        </button>
      )}
    </section>
  )
}
