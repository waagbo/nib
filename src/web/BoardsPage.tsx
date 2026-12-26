import { useEffect, useState } from "react";
import { limits, type Board } from "../shared/types.js";
import { api, message } from "./api.js";
import { AddForm } from "./forms.js";
import { follow, navigate } from "./router.js";

export function BoardsPage() {
  const [boards, setBoards] = useState<Board[]>();
  const [error, setError] = useState("");

  useEffect(() => {
    api<Board[]>("GET", "/boards").then(setBoards, (e) => setError(message(e)));
  }, []);

  async function create(name: string) {
    try {
      const board = await api<Board>("POST", "/boards", { name });
      navigate(`/boards/${board.id}`);
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    }
  }

  return (
    <main className="boards">
      <h1>My boards</h1>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <AddForm label="New board name" button="Create board" maxLength={limits.name} onAdd={create} />
      {boards?.length === 0 && <p>No boards yet. Make your first one above.</p>}
      <ul className="tiles">
        {boards?.map((board) => (
          <li key={board.id}>
            <a href={`/boards/${board.id}`} onClick={follow}>
              {board.name}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
