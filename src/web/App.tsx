import { useEffect, useState } from "react";
import type { User } from "../shared/types";
import { api, ApiError, message, session } from "./api";
import { AuthPage } from "./AuthPage";
import { BoardPage } from "./BoardPage";
import { BoardsPage } from "./BoardsPage";
import { Link, navigate, usePath } from "./router";
import { Avatar } from "./ui";

export function App() {
  // undefined while asking the server, null when logged out.
  const [user, setUser] = useState<User | null>();
  const [error, setError] = useState("");
  const path = usePath();

  useEffect(() => {
    session.onExpired = () => setUser(null);
    api<User>("GET", "/me").then(setUser, (err) => {
      if (!(err instanceof ApiError && err.status === 401)) setError(message(err));
    });
  }, []);

  if (error) return <p className="notice">{error}</p>;
  if (user === undefined) return <p className="notice">Loading…</p>;
  // The address stays as it is, so a link to a board still works after logging in.
  if (user === null) return <AuthPage onLogin={setUser} />;

  async function logOut() {
    try {
      await api("POST", "/logout");
      navigate("/");
      setUser(null);
    } catch (err) {
      alert(message(err));
    }
  }

  const board = /^\/boards\/(\d+)(?:\/cards\/(\d+))?\/?$/.exec(path);

  return (
    <>
      <nav className="topbar">
        <Link href="/" className="brand">
          Taskboard
        </Link>
        <span className="spacer" />
        <Avatar id={user.id} name={user.name} />
        <span className="user-name">{user.name}</span>
        <button type="button" onClick={logOut}>
          Log out
        </button>
      </nav>
      {board ? (
        <BoardPage
          key={board[1]}
          boardId={Number(board[1])}
          cardId={board[2] ? Number(board[2]) : null}
          user={user}
        />
      ) : path === "/" ? (
        <BoardsPage user={user} />
      ) : (
        <p className="notice">
          There is nothing here. <Link href="/">Go to your boards</Link>
        </p>
      )}
    </>
  );
}
