import { useEffect, useState } from "react";
import type { User } from "../shared/types";
import { api } from "./api";
import { CardDialog } from "./CardDialog";
import { Lists } from "./Lists";
import { Members } from "./Members";
import { Link, navigate } from "./router";
import { useBoard } from "./useBoard";
import { Avatar, EditableName } from "./ui";

export function BoardPage({ boardId, cardId, user }: { boardId: number; cardId: number | null; user: User }) {
  const { board, gone, error, clearError, change } = useBoard(boardId);
  const [showMembers, setShowMembers] = useState(false);
  const boardPath = `/boards/${boardId}`;
  const card = board?.lists.flatMap((list) => list.cards).find((c) => c.id === cardId);

  useEffect(() => {
    if (board) document.title = `${board.name} · Taskboard`;
  }, [board?.name]);

  // A link to a card that has since been deleted shows just the board.
  useEffect(() => {
    if (board && cardId !== null && !card) navigate(boardPath, { replace: true });
  }, [board, cardId, card, boardPath]);

  if (gone) {
    return (
      <p className="notice">
        This board does not exist, or you are not a member of it. <Link href="/">Go to your boards</Link>
      </p>
    );
  }
  if (!board) return <p className="notice">{error || "Loading…"}</p>;

  const isOwner = board.ownerId === user.id;

  async function deleteBoard() {
    if (!confirm(`Delete the board "${board!.name}" with all its lists and cards? This cannot be undone.`)) return;
    let deleted = false;
    await change(async () => {
      await api("DELETE", `/boards/${boardId}`);
      deleted = true;
    });
    if (deleted) navigate("/");
  }

  return (
    <main className="board-page">
      <header className="board-header">
        <h1>
          <EditableName
            label="board"
            value={board.name}
            onSave={(name) =>
              change(
                () => api("PATCH", `/boards/${boardId}`, { name }),
                (b) => ({ ...b, name }),
              )
            }
          />
        </h1>
        <span className="spacer" />
        <button type="button" className="members-button" onClick={() => setShowMembers(true)}>
          <span className="avatars">
            {board.members.slice(0, 4).map((member) => (
              <Avatar key={member.id} id={member.id} name={member.name} />
            ))}
          </span>
          Members ({board.members.length})
        </button>
        {isOwner && (
          <button type="button" className="danger" onClick={deleteBoard}>
            Delete board
          </button>
        )}
      </header>
      {error && (
        <div className="toast" role="alert">
          {error}
          <button type="button" className="icon" aria-label="Dismiss" onClick={clearError}>
            ✕
          </button>
        </div>
      )}
      <Lists board={board} change={change} />
      {showMembers && <Members board={board} user={user} change={change} onClose={() => setShowMembers(false)} />}
      {card && (
        <CardDialog
          key={card.id}
          card={card}
          board={board}
          change={change}
          error={error}
          // Going back keeps the Back button from reopening the card. A card reached by
          // its own link has no board behind it in the history.
          onClose={() => {
            clearError();
            if (history.state === "from-board") history.back();
            else navigate(boardPath, { replace: true });
          }}
        />
      )}
    </main>
  );
}
