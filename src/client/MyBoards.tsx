import { useEffect, useState, type SubmitEvent } from "react";
import { isAt, Link, navigate } from "./address";
import { api, type Board } from "./api";

/** `notice` is why the User was brought here, if they did not come on their own. */
export function MyBoards({ notice }: { notice: string }) {
  // undefined until loaded
  const [boards, setBoards] = useState<Board[]>();
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Board[]>("GET", "/boards").then(setBoards, (failure) => setError(failure.message));
  }, []);

  async function create(event: SubmitEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const board = await api<Board>("POST", "/boards", { name });
      if (isAt("/")) navigate(`/boards/${board.id}`);
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="boards">
      <h1>My boards</h1>
      {(error || notice) && (
        <p className="error" role="alert">
          {error || notice}
        </p>
      )}
      {boards?.length === 0 && (
        <p>You have no boards yet. To make your first one, give it a name below and choose “Create board”.</p>
      )}
      {boards && boards.length > 0 && (
        <ul className="board-list">
          {boards.map((board) => (
            <li key={board.id}>
              <Link to={`/boards/${board.id}`}>{board.name}</Link>
            </li>
          ))}
        </ul>
      )}
      <form className="inline-form" onSubmit={create} noValidate>
        <label>
          New board name
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="submit" disabled={busy}>
          Create board
        </button>
      </form>
    </main>
  );
}
