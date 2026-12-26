import { useState, type FormEvent } from "react";
import { api, type BoardDetails, type User } from "./api.js";
import { useBoardChange } from "./useBoardChange.js";

interface Props {
  board: BoardDetails;
  userId: number;
  reload: () => Promise<void>;
  fail: (failure: unknown) => void;
  onLeave: () => void;
  /** The Board screen is busy with a change of its own. */
  disabled: boolean;
}

export function Members({ board, userId, reload, fail, onLeave, disabled }: Props) {
  const path = `/api/boards/${board.id}/members`;
  const [email, setEmail] = useState("");
  const isOwner = board.ownerId === userId;
  const { change, problem, busy } = useBoardChange(reload, fail);

  async function invite(event: FormEvent) {
    event.preventDefault();
    if (await change(() => api("POST", path, { email }))) setEmail("");
  }

  function remove(member: User) {
    if (!window.confirm(`Remove ${member.name} from the board “${board.name}”?`)) return;
    void change(() => api("DELETE", `${path}/${member.id}`));
  }

  return (
    <section className="members" aria-labelledby="members-heading">
      <h2 id="members-heading">Members</h2>
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <ul>
        {board.members.map((member) => (
          <li key={member.id}>
            <span>
              {member.name}
              {member.id === userId && " (you)"}
              <small> {member.email}</small>
            </span>
            {member.id === board.ownerId ? (
              <strong>Owner</strong>
            ) : member.id === userId ? (
              <button className="danger" disabled={disabled} onClick={onLeave}>
                Leave board
              </button>
            ) : (
              isOwner && (
                <button className="danger" disabled={busy} onClick={() => remove(member)} aria-label={`Remove ${member.name}`}>
                  Remove
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      <form className="inline" onSubmit={invite}>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-label="Email of the person to invite"
          placeholder="Email of a User"
        />
        <button disabled={busy}>Invite</button>
      </form>
    </section>
  );
}
