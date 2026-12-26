import { useState, type FormEvent } from "react";
import type { BoardContents, User } from "../shared/types";
import { api } from "./api";
import styles from "./Members.module.css";
import { Modal } from "./Modal";
import { navigate } from "./nav";
import ui from "./ui.module.css";
import type { Change } from "./useBoard";

type Props = {
  board: BoardContents;
  me: User;
  change: Change;
  notice: string;
  onClose: () => void;
};

export function Members({ board, me, change, notice, onClose }: Props) {
  const [email, setEmail] = useState("");
  const owner = board.ownerId === me.id;
  const url = `/api/boards/${board.id}/members`;

  async function invite(event: FormEvent) {
    event.preventDefault();
    if (await change(() => api("POST", url, { email }))) setEmail("");
  }

  function remove(member: User) {
    if (!confirm(`Remove ${member.name} from "${board.name}"?`)) return;
    void change(() => api("DELETE", `${url}/${member.id}`));
  }

  async function leave() {
    if (!confirm(`Leave "${board.name}"? You need a new invitation to come back.`)) return;
    let left = false;
    await change(async () => {
      await api("DELETE", `${url}/${me.id}`);
      left = true;
      navigate("/");
    });
    if (!left) onClose();
  }

  return (
    <Modal label="Members" onClose={onClose}>
      <h2>Members</h2>
      <ul className={styles.members}>
        {board.members.map((member) => (
          <li key={member.id} className={ui.spread}>
            <span className={styles.who}>
              <strong>{member.name}</strong>
              <span className={ui.muted}>
                {member.email}
                {member.id === board.ownerId && " · owner"}
              </span>
            </span>
            {owner && member.id !== me.id && (
              <button className={ui.danger} onClick={() => remove(member)} aria-label={`Remove ${member.name}`}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {owner && (
        <form className={ui.row} onSubmit={invite}>
          <input
            type="email"
            aria-label="Email to invite"
            placeholder="Email of their account"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            maxLength={254}
          />
          <button type="submit">Invite</button>
        </form>
      )}
      {notice && (
        <p className={ui.error} role="alert">
          {notice}
        </p>
      )}
      <div className={ui.spread}>
        {owner ? (
          <span />
        ) : (
          <button className={ui.danger} onClick={leave}>
            Leave board
          </button>
        )}
        <button onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
