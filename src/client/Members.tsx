import type { BoardDetail, User } from "../shared/types.js";
import { api } from "./api.js";
import type { BoardState } from "./useBoard.js";
import { AddForm, focusIfLost, Modal, useSubmit } from "./ui.js";
import styles from "./ui.module.css";

export function Members({ board, user, state, onClose }: {
  board: BoardDetail;
  user: User;
  state: BoardState;
  onClose(): void;
}) {
  const owner = board.ownerId === user.id;
  const { busy, error, submit } = useSubmit(state.recover);
  const url = `/api/boards/${board.id}/members`;
  return (
    <Modal label="Members" onClose={onClose}>
      <h2 tabIndex={-1}>Members</h2>
      <ul className={styles.members}>
        {board.members.map((member) => (
          <li key={member.id}>
            <span>{member.name} <small>{member.email}</small>{member.id === board.ownerId && " (owner)"}</span>
            {owner && member.id !== user.id && (
              <button type="button" disabled={busy} aria-label={`Remove ${member.name}`}
                onClick={() => submit(async () => {
                  await api("DELETE", `${url}/${member.id}`);
                  await state.reload();
                  focusIfLost();
                })}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {error && <p role="alert" className="error">{error}</p>}
      {owner && (
        <AddForm label="Email to invite" button="Invite" type="email" onError={state.recover}
          onAdd={async (email) => {
            await api("POST", url, { email });
            void state.reload();
          }} />
      )}
      <div className={styles.row}>
        {!owner && (
          <button type="button" className="danger" disabled={busy}
            onClick={() => submit(async () => {
              await api("DELETE", `${url}/${user.id}`);
              state.leave();
            })}>
            Leave board
          </button>
        )}
        <button type="button" onClick={onClose}>Close</button>
      </div>
    </Modal>
  );
}
