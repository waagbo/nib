import { api } from "./api.js";
import { limits, type Card, type User } from "../shared/types.js";
import { CardDialog } from "./CardDialog.js";
import { EditableName } from "./forms.js";
import { Lists } from "./Lists.js";
import { Members } from "./Members.js";
import { follow, navigate } from "./router.js";
import { useBoard } from "./useBoard.js";
import { useState } from "react";

export function BoardPage({ boardId, user }: { boardId: number; user: User }) {
  const { board, error, change } = useBoard(boardId);
  const [openId, setOpenId] = useState<number>();

  if (!board) {
    return (
      <main className="boards">
        {error ? <p className="error">{error}</p> : <p>Loading…</p>}
        <a href="/" onClick={follow}>
          Back to my boards
        </a>
      </main>
    );
  }

  const open: Card | undefined = board.lists.flatMap((l) => l.cards).find((c) => c.id === openId);
  const owner = board.ownerId === user.id;

  return (
    <main className="board">
      <div className="boardbar">
        <a href="/" onClick={follow}>
          ← My boards
        </a>
        <h1>
          <EditableName
            label="Rename board"
            value={board.name}
            maxLength={limits.name}
            onSave={(name) =>
              change(
                () => api("PATCH", `/boards/${board.id}`, { name }),
                (b) => ({ ...b, name }),
              )
            }
          />
        </h1>
        <Members board={board} user={user} change={change} />
        {owner && (
          <button
            className="danger"
            onClick={async () => {
              if (!confirm(`Delete the board "${board.name}" with everything on it?`)) return;
              await change(async () => {
                await api("DELETE", `/boards/${board.id}`);
                navigate("/");
              });
            }}
          >
            Delete board
          </button>
        )}
      </div>
      {error && (
        <p className="error banner" role="alert">
          {error}
        </p>
      )}
      <Lists board={board} change={change} onOpen={setOpenId} />
      {open && (
        <CardDialog
          key={open.id}
          card={open}
          members={board.members}
          change={change}
          onClose={() => setOpenId(undefined)}
        />
      )}
    </main>
  );
}
