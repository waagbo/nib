import { useState, type FormEvent } from "react";
import { api, messageOf } from "./api.js";
import { LoadState } from "./LoadState.js";
import { boardHref } from "./route.js";
import { useLoaded } from "./useLoaded.js";
import { useOnScreen } from "./useOnScreen.js";

export function MyBoardsScreen() {
  const { data: boards, error, reload } = useLoaded(api.boards);
  const [name, setName] = useState("");
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);
  const onScreen = useOnScreen();

  async function create(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaveError("");
    try {
      const board = await api.createBoard(name);
      if (onScreen.current) location.hash = boardHref(board.id);
    } catch (error) {
      setSaveError(`The board was not created. ${messageOf(error)}`);
      setBusy(false);
    }
  }

  return (
    <main className="page">
      <h1>My boards</h1>
      {!boards ? (
        <LoadState error={error} onRetry={() => void reload()} />
      ) : (
        <>
          {boards.length === 0 ? (
            <p>You have no boards yet.</p>
          ) : (
            <ul className="boards">
              {boards.map((board) => (
                <li key={board.id}>
                  <a href={boardHref(board.id)}>{board.name}</a>
                </li>
              ))}
            </ul>
          )}
          <form className="panel" onSubmit={create} noValidate>
            <label>
              New board
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name of the board" />
            </label>
            {saveError && (
              <p className="error" role="alert">
                {saveError}
              </p>
            )}
            <button type="submit" disabled={busy}>
              Create board
            </button>
          </form>
        </>
      )}
    </main>
  );
}
