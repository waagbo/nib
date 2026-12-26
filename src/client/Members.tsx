import { useState, type SubmitEvent } from "react";
import { leaveBoardScreen } from "./address";
import { api, RequestError, type OpenBoard, type User } from "./api";
import { useAttempt } from "./useAttempt";

interface Props {
  board: OpenBoard;
  user: User;
  /** Loads the Board again after its Members have changed, which can also unassign Cards. */
  onChange: () => Promise<void>;
}

export function Members({ board, user, onChange }: Props) {
  const [email, setEmail] = useState("");
  const { error, busy, attempt } = useAttempt();
  const isOwner = board.ownerId === user.id;

  function add(event: SubmitEvent) {
    event.preventDefault();
    attempt(async () => {
      await api("POST", `/boards/${board.id}/members`, { email });
      setEmail("");
      await onChange();
    });
  }

  function remove(member: User) {
    if (!window.confirm(`Remove ${member.name} from the board “${board.name}”?`)) return;
    attempt(async () => {
      try {
        await api("DELETE", `/boards/${board.id}/members/${member.id}`);
      } catch (failure) {
        // They have gone already, so the list on screen is out of date.
        if (failure instanceof RequestError && failure.status === 404) await onChange();
        throw failure;
      }
      await onChange();
    });
  }

  function leave() {
    if (!window.confirm(`Leave the board “${board.name}”? A member would have to add you again.`)) return;
    attempt(async () => {
      await api("DELETE", `/boards/${board.id}/members/${user.id}`);
      leaveBoardScreen(board.id);
    });
  }

  return (
    <section className="members">
      <h2 id="members-heading">Members</h2>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <ul aria-labelledby="members-heading">
        {board.members.map((member) => (
          <li key={member.id}>
            <span className="person">
              <strong>{member.name}</strong> <span className="muted">{member.email}</span>
            </span>
            {member.id === board.ownerId ? (
              <span className="muted">Owner</span>
            ) : member.id === user.id ? (
              <button type="button" className="quiet danger" onClick={leave} disabled={busy}>
                Leave board
              </button>
            ) : (
              isOwner && (
                <button
                  type="button"
                  className="quiet danger"
                  aria-label={`Remove ${member.name}`}
                  onClick={() => remove(member)}
                  disabled={busy}
                >
                  Remove
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      <form className="inline-form" onSubmit={add} noValidate>
        <label>
          Add a member by email
          <input type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <button type="submit" disabled={busy}>
          Add member
        </button>
      </form>
    </section>
  );
}
