import type { BoardContents, User } from '../../shared/api.js';
import type { BoardStore } from '../boardStore.js';
import { formKeys } from '../forms.js';
import { useAddForm, withAdded } from '../resource.js';
import { me } from '../session.js';
import { FormError } from '../states.js';
import { useStore } from '../store.js';
import { UnconfirmedRemovals } from './UnconfirmedRemovals.js';

export function Members({ board, contents }: { board: BoardStore; contents: BoardContents }) {
  const isOwner = useStore(me).data?.id === contents.ownerId;
  const { pending, errors } = useStore(board.removals);

  function remove(member: User) {
    // The email tells apart two members with the same name.
    if (window.confirm(`Remove ${member.name} (${member.email}) from this board?`)) void board.removeMember(member);
  }

  return (
    <section className="members" aria-label="Members">
      <h2>Members</h2>
      <ul>
        {contents.members.map((member) => (
          <li key={member.id}>
            {member.name}
            {member.id === contents.ownerId && ' (owner)'}
            {isOwner && member.id !== contents.ownerId && (
              <button
                type="button"
                aria-label={`Remove ${member.name}`}
                disabled={pending.includes(member.id)}
                onClick={() => remove(member)}
              >
                {pending.includes(member.id) ? 'Removing…' : 'Remove'}
              </button>
            )}
            <FormError message={errors[member.id] ?? ''} />
          </li>
        ))}
      </ul>
      <UnconfirmedRemovals store={board.removals} there={contents.members} />
      {isOwner && <Invite board={board} boardId={contents.id} />}
    </section>
  );
}

/** As the server orders them. */
const byName = (a: User, b: User) => a.name.toLowerCase().localeCompare(b.name.toLowerCase());

function Invite({ board, boardId }: { board: BoardStore; boardId: string }) {
  const form = useAddForm<BoardContents, User>(
    formKeys.invite(boardId),
    board.contents,
    `/api/boards/${boardId}/members`,
    (contents, user) => ({ ...contents, members: withAdded(contents.members, user).sort(byName) }),
  );
  return (
    <form onSubmit={form.submit}>
      <label>
        Email of a user <input inputMode="email" autoComplete="off" autoCapitalize="none" {...form.input('email')} />
      </label>{' '}
      <button disabled={form.saving}>{form.saving ? 'Inviting…' : 'Invite'}</button>
      <FormError message={form.error} />
    </form>
  );
}
