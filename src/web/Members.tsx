import { useState } from "react";
import type { FullBoard, User } from "../shared/types";
import { api, message } from "./api";
import { navigate } from "./router";
import type { Change } from "./useBoard";
import { Avatar, Dialog, ErrorText, useSubmit } from "./ui";

interface Props {
  board: FullBoard;
  user: User;
  change: Change;
  onClose: () => void;
}

export function Members({ board, user, change, onClose }: Props) {
  const [email, setEmail] = useState("");
  const [removeError, setRemoveError] = useState("");
  /** A change whose error is thrown here, to be shown in the dialog rather than behind it. */
  async function send(method: string, path: string, body?: unknown) {
    let failure: unknown;
    await change(() => api(method, path, body).catch((err) => void (failure = err)));
    if (failure) throw failure;
  }
  const invite = useSubmit(async () => {
    await send("POST", `/boards/${board.id}/members`, { email });
    setEmail("");
  });

  async function remove(member: User) {
    const self = member.id === user.id;
    if (!confirm(self ? `Leave the board "${board.name}"?` : `Remove ${member.name} from this board?`)) return;
    setRemoveError("");
    try {
      const path = `/boards/${board.id}/members/${member.id}`;
      if (self) {
        // Not through send(): after leaving, the board can no longer be read again.
        await api("DELETE", path);
        navigate("/");
      } else {
        await send("DELETE", path);
      }
    } catch (err) {
      setRemoveError(message(err));
    }
  }

  return (
    <Dialog title="Members" onClose={onClose}>
      <ul className="member-list">
        {board.members.map((member) => (
          <li key={member.id}>
            <Avatar id={member.id} name={member.name} />
            <span className="member-name">
              {member.name}
              <small>{member.email}</small>
            </span>
            {member.id === board.ownerId ? (
              <small>Owner</small>
            ) : member.id === user.id ? (
              <button type="button" className="danger" onClick={() => remove(member)}>
                Leave
              </button>
            ) : (
              user.id === board.ownerId && (
                <button type="button" className="danger" onClick={() => remove(member)}>
                  Remove
                </button>
              )
            )}
          </li>
        ))}
      </ul>
      <ErrorText>{removeError}</ErrorText>
      <form onSubmit={invite.submit}>
        <label>
          Invite by email
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <small>They need to have signed up already.</small>
        </label>
        <ErrorText>{invite.error}</ErrorText>
        <button type="submit" className="primary" disabled={invite.busy}>
          Invite
        </button>
      </form>
    </Dialog>
  );
}
