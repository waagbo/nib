import { useCallback, useEffect, useState } from "react";
import type { User } from "../shared/types";
import { api, ApiError, messageOf, onSessionEnded } from "./api";
import styles from "./App.module.css";
import { AuthForm } from "./AuthForm";
import { BoardPage } from "./BoardPage";
import { Boards } from "./Boards";
import { Modal } from "./Modal";
import { mayLeave, navigate, setLeaveGuard, usePath } from "./nav";
import ui from "./ui.module.css";

export function App() {
  const [user, setUser] = useState<User | null>();
  const [expired, setExpired] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  /** Grows with each new login over an expired one, to make the screen read its data again. */
  const [logins, setLogins] = useState(0);
  const path = usePath();
  const boardId = path.match(/^\/boards\/(\d+)$/)?.[1];
  const notify = useCallback((message: string) => setNotice(message), []);

  useEffect(() => {
    onSessionEnded(() => setExpired(true));
    api<User>("GET", "/api/me").then(
      (me) => setUser(me),
      (error) => (error instanceof ApiError && error.status === 401 ? setUser(null) : setFailure(messageOf(error))),
    );
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  function loggedIn(next: User) {
    // Another person must not see what the last one had on screen.
    if (user && user.id !== next.id) {
      setLeaveGuard(null);
      navigate("/", { force: true });
    }
    setExpired(false);
    setNotice("");
    setUser(next);
    setLogins((n) => n + 1);
  }

  async function logOut() {
    if (!mayLeave()) return;
    try {
      await api("POST", "/api/logout");
    } catch (error) {
      // Logged out already is as good.
      if (!(error instanceof ApiError && error.status === 401)) return notify(messageOf(error));
    }
    setLeaveGuard(null);
    navigate("/", { force: true });
    setExpired(false);
    setUser(null);
  }

  if (failure) return <p className={styles.auth}>{failure}. Reload the page to try again.</p>;
  if (user === undefined) return null;
  if (user === null) {
    return (
      <main className={styles.auth}>
        <AuthForm onLogin={loggedIn} />
      </main>
    );
  }

  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <a
          className={styles.brand}
          href="/"
          onClick={(event) => {
            event.preventDefault();
            navigate("/");
          }}
        >
          Taskboard
        </a>
        <span className={styles.who}>{user.name}</span>
        <button onClick={logOut}>Log out</button>
      </header>
      <main className={styles.main} key={user.id}>
        {boardId ? (
          <BoardPage key={boardId} id={Number(boardId)} me={user} refresh={logins} notify={notify} />
        ) : (
          <Boards refresh={logins} notify={notify} />
        )}
      </main>
      <div className={styles.notices} role="status">
        {notice && (
          <div className={styles.notice}>
            {notice}
            <button className={ui.row} onClick={() => setNotice("")} aria-label="Dismiss">
              ✕
            </button>
          </div>
        )}
      </div>
      {expired && (
        <Modal label="Your login has ended">
          <AuthForm title="Your login has ended. Log in again" onLogin={loggedIn} />
          <button onClick={logOut}>Log out</button>
        </Modal>
      )}
    </div>
  );
}
