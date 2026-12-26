import { useEffect, useState } from "react";
import { LIMITS, type Board, type User } from "../shared/types";
import { api, message } from "./api";
import { Link, navigate } from "./router";
import { ErrorText, useSubmit } from "./ui";

export function BoardsPage({ user }: { user: User }) {
  const [boards, setBoards] = useState<Board[]>();
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    const board = await api<Board>("POST", "/boards", { name });
    navigate(`/boards/${board.id}`);
  });

  useEffect(() => {
    document.title = "My boards · Taskboard";
    api<Board[]>("GET", "/boards").then(setBoards, (err) => setLoadError(message(err)));
  }, []);

  return (
    <main className="boards">
      <h1>My boards</h1>
      <ErrorText>{loadError}</ErrorText>
      {!boards && !loadError && <p>Loading…</p>}
      {boards?.length === 0 && <p>You have no boards yet. Make your first one below.</p>}
      <ul className="board-grid">
        {boards?.map((board) => (
          <li key={board.id}>
            <Link href={`/boards/${board.id}`} className="board-tile">
              <strong>{board.name}</strong>
              <small>{board.ownerId === user.id ? "Owner" : "Member"}</small>
            </Link>
          </li>
        ))}
      </ul>
      <form className="panel new-board" onSubmit={submit}>
        <label>
          New board
          <input required maxLength={LIMITS.name} placeholder="Board name" value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="submit" className="primary" disabled={busy || !name.trim()}>
          Create board
        </button>
        <ErrorText>{error}</ErrorText>
      </form>
    </main>
  );
}
