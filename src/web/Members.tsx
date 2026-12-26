import { limits, type BoardDetail, type User } from "../shared/types.js";
import { api } from "./api.js";
import { AddForm } from "./forms.js";
import { navigate } from "./router.js";
import type { Change } from "./types.js";

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => [...word][0] ?? "")
    .join("")
    .toUpperCase();

export function Members({ board, user, change }: { board: BoardDetail; user: User; change: Change }) {
  const owner = board.ownerId === user.id;

  function remove(member: User) {
    const self = member.id === user.id;
    if (!confirm(self ? "Leave this board?" : `Remove ${member.name} from this board?`)) return;
    void change(async () => {
      await api("DELETE", `/boards/${board.id}/members/${member.id}`);
      if (self) navigate("/");
    });
  }

  return (
    <details className="members">
      <summary>Members ({board.members.length})</summary>
      <div className="panel">
        <ul>
          {board.members.map((member) => (
            <li key={member.id}>
              <span>
                <strong>{member.name}</strong>
                {member.id === board.ownerId && <em> owner</em>}
                <small>{member.email}</small>
              </span>
              {member.id !== board.ownerId && (owner || member.id === user.id) && (
                <button className="quiet" onClick={() => remove(member)}>
                  {member.id === user.id ? "Leave" : "Remove"}
                </button>
              )}
            </li>
          ))}
        </ul>
        {owner && (
          <AddForm
            label="Email to invite"
            button="Invite"
            type="email"
            maxLength={limits.email}
            onAdd={(email) => change(() => api("POST", `/boards/${board.id}/members`, { email }))}
          />
        )}
      </div>
    </details>
  );
}
