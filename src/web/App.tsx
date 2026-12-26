import { useCallback, useEffect, useState } from "react";
import type { User } from "../shared/types.js";
import { api, ApiError } from "./api.js";
import { Link, usePath } from "./router.js";
import { BoardScreen } from "./screens/BoardScreen.js";
import { MyBoards } from "./screens/MyBoards.js";
import { SignUp } from "./screens/SignUp.js";
import { Failed, Loading } from "./status.js";

export function App() {
  // `null` means: not logged in.
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState("");
  const path = usePath();

  const load = useCallback(async () => {
    setError("");
    try {
      setUser(await api<User>("GET", "/api/me"));
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) setUser(null);
      else setError((failure as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  if (error) return <Failed message={error} onRetry={() => void load()} />;
  if (user === undefined) return <Loading />;
  if (user === null) return <SignUp onSignedUp={setUser} />;

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];
  return (
    <>
      <header>
        <Link to="/">My boards</Link>
        <span>{user.name}</span>
      </header>
      {boardId ? <BoardScreen key={boardId} id={Number(boardId)} /> : <MyBoards />}
    </>
  );
}
