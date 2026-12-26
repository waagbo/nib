import { useState, type FormEvent } from "react";
import { api, type Board } from "./api.js";
import { boardLink } from "./useBoardId.js";
import { useServerData, type OnFailure } from "./useServerData.js";

interface Props {
  notice: string;
  onFailure: OnFailure;
}

export function MyBoards({ notice, onFailure }: Props) {
  const { data: boards, error, reload, change } = useServerData<Board[]>("/api/boards", onFailure);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    await change(async () => {
      const from = window.location.hash;
      const board = await api<Board>("POST", "/api/boards", { name });
      // A slow answer mustn't pull the User away from wherever they have gone since.
      if (window.location.hash === from) window.location.hash = boardLink(board.id);
    });
    setBusy(false);
  }

  return (
    <main className="page">
      <h1>My boards</h1>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <form className="inline" onSubmit={create}>
        <input value={name} onChange={(e) => setName(e.target.value)} aria-label="New board name" placeholder="New board name" />
        <button disabled={busy}>Create board</button>
      </form>
      {!boards ? (
        error ? (
          <button onClick={reload}>Try again</button>
        ) : (
          <p>Loading…</p>
        )
      ) : boards.length === 0 ? (
        <p>You have no boards yet. Create one above.</p>
      ) : (
        <ul className="boards">
          {boards.map((board) => (
            <li key={board.id}>
              <a href={boardLink(board.id)}>{board.name}</a>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
