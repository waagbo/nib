import { useCallback, useEffect, useState } from "react";
import { navigate, usePath } from "./address";
import { api, onLoginEnded, type User } from "./api";
import { AuthScreen } from "./AuthScreen";
import { BoardScreen } from "./BoardScreen";
import { Header } from "./Header";
import { MyBoards } from "./MyBoards";

export function App() {
  // undefined until the server has said whether anyone is logged in
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const path = usePath();
  const boardId = /^\/boards\/(\d+)\/?$/.exec(path)?.[1];

  const leaveMissingBoard = useCallback((message: string) => {
    setNotice(message);
    navigate("/", { replace: true });
  }, []);

  // A notice is about the way here, so it goes once the User moves on or their login ends.
  useEffect(() => {
    if (boardId || user === null) setNotice("");
  }, [boardId, user]);

  useEffect(() => {
    onLoginEnded(() => setUser(null));
    const check = () => {
      api<User>("GET", "/me").then(
        (me) => {
          setError("");
          setUser(me);
        },
        (failure) => {
          if (failure.status !== 401) setError(failure.message);
        },
      );
    };
    check();
    // The login may have ended while the User was away, for example in another tab.
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, []);

  if (user === undefined) {
    return (
      error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )
    );
  }
  if (user === null) return <AuthScreen onLogin={setUser} />;
  return (
    <>
      <Header user={user} onLogout={() => setUser(null)} />
      {boardId ? (
        <BoardScreen key={boardId} id={boardId} user={user} onMissing={leaveMissingBoard} />
      ) : (
        <MyBoards notice={notice} />
      )}
    </>
  );
}
