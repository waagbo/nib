import { useEffect, useState } from "react";
import type { User } from "../shared/types.js";
import { api, ApiError, loggedOut, message } from "./api.js";
import { AuthPage } from "./AuthPage.js";
import { BoardPage } from "./BoardPage.js";
import { BoardsPage } from "./BoardsPage.js";
import { follow, navigate, usePath } from "./router.js";

export function App() {
  // undefined while we do not know yet, null when nobody is logged in.
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState("");
  const path = usePath();

  useEffect(() => {
    const forget = () => setUser(null);
    window.addEventListener(loggedOut, forget);
    api<User>("GET", "/me").then(setUser, (e) => {
      if (e instanceof ApiError && e.status === 401) setUser(null);
      else setError(message(e));
    });
    return () => window.removeEventListener(loggedOut, forget);
  }, []);

  if (error) return <p className="notice error">{error}</p>;
  if (user === undefined) return <p className="notice">Loading…</p>;
  if (user === null) return <AuthPage onLogin={setUser} />;

  async function logOut() {
    try {
      await api("POST", "/logout");
      setUser(null);
      navigate("/");
    } catch (e) {
      alert(message(e));
    }
  }

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];
  return (
    <div className="app">
      <header className="topbar">
        <a href="/" className="brand" onClick={follow}>
          Taskboard
        </a>
        <span className="who">{user.name}</span>
        <button className="quiet" onClick={logOut}>
          Log out
        </button>
      </header>
      {boardId ? <BoardPage key={boardId} boardId={Number(boardId)} user={user} /> : <BoardsPage />}
    </div>
  );
}
