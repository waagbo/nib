import { useEffect, useState, type FormEvent } from "react";
import type { Board } from "../shared/types";
import { api, messageOf } from "./api";
import styles from "./Boards.module.css";
import { navigate } from "./nav";
import ui from "./ui.module.css";

export function Boards({ refresh, notify }: { refresh: number; notify: (message: string) => void }) {
  const [boards, setBoards] = useState<Board[]>();
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    api<Board[]>("GET", "/api/boards").then(setBoards, (error) => notify(messageOf(error)));
  }, [refresh, notify]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setCreating(true);
    try {
      const board = await api<Board>("POST", "/api/boards", { name });
      setBoards((all) => [...(all ?? []), board]);
      setName("");
    } catch (error) {
      notify(messageOf(error));
    }
    setCreating(false);
  }

  return (
    <div className={styles.page}>
      <h1>My boards</h1>
      {boards?.length === 0 && <p className={ui.muted}>You have no boards yet.</p>}
      <ul className={styles.boards}>
        {boards?.map((board) => (
          <li key={board.id}>
            <a
              href={`/boards/${board.id}`}
              onClick={(event) => {
                if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                event.preventDefault();
                navigate(`/boards/${board.id}`);
              }}
            >
              {board.name}
            </a>
          </li>
        ))}
      </ul>
      <form className={ui.row} onSubmit={create}>
        <label className={ui.hidden} htmlFor="new-board">
          New board
        </label>
        <input
          id="new-board"
          placeholder="Name of a new board"
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          maxLength={100}
        />
        <button type="submit" disabled={creating}>
          Create board
        </button>
      </form>
    </div>
  );
}
