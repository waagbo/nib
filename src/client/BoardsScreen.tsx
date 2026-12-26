import { useCallback, useEffect, useState } from "react";
import type { Board } from "../shared/types.js";
import { api, messageOf } from "./api.js";
import { navigate } from "./router.js";
import { AddForm, LoadState } from "./ui.js";
import styles from "./ui.module.css";

export function BoardsScreen({ epoch }: { epoch: number }) {
  const [boards, setBoards] = useState<Board[]>();
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setBoards(await api<Board[]>("GET", "/api/boards"));
    } catch (failure) {
      setError(messageOf(failure));
    }
  }, []);
  useEffect(() => { void load(); }, [load, epoch]);

  return (
    <main className={styles.page}>
      <h1 tabIndex={-1}>My boards</h1>
      {!boards && <LoadState what="your boards" error={error} onRetry={load} />}
      {boards && (
        <>
          {error && <p role="alert" className="error">Could not refresh your boards. {error}</p>}
          {boards.length === 0 && <p>You have no boards yet. Name one below to create it.</p>}
          <ul className={styles.boards}>
            {boards.map((board) => (
              <li key={board.id}>
                <a href={`/boards/${board.id}`}
                  onClick={(event) => {
                    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
                    event.preventDefault();
                    navigate(`/boards/${board.id}`);
                  }}>
                  {board.name}
                </a>
              </li>
            ))}
          </ul>
          <AddForm label="New board name" button="Create board" onAdd={async (name) => {
            await api("POST", "/api/boards", { name });
            void load();
          }} />
        </>
      )}
    </main>
  );
}
