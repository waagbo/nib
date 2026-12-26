import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "../shared/types.js";
import { api, messageOf, onLoggedOut, statusOf } from "./api.js";
import { AuthScreen } from "./AuthScreen.js";
import { BoardScreen } from "./BoardScreen.js";
import { BoardsScreen } from "./BoardsScreen.js";
import { discardUnsaved, mayDiscard } from "./drafts.js";
import { clearNotices, dismiss, notify, useNotices } from "./notices.js";
import { navigate, redirect, usePath } from "./router.js";
import { LoadState } from "./ui.js";
import styles from "./ui.module.css";

export function App() {
  // undefined: not known yet. null: not logged in.
  const [user, setUser] = useState<User | null>();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  /** Goes up at each new login, so that screens load again. */
  const [epoch, setEpoch] = useState(0);
  const current = useRef(user);
  current.current = user;
  const path = usePath();
  const notices = useNotices();

  const loadUser = useCallback(async () => {
    setLoadError(null);
    try {
      setUser(await api<User>("GET", "/api/me"));
    } catch (error) {
      if (statusOf(error) === 401) setUser(null);
      else setLoadError(messageOf(error));
    }
  }, []);

  useEffect(() => {
    onLoggedOut(() => { if (current.current) setEnded(true); });
    void loadUser();
  }, [loadUser]);

  function logBackIn(next: User) {
    if (next.id !== current.current!.id) {
      // Someone else: nothing of the previous user's stays on the screen.
      discardUnsaved();
      clearNotices(true);
      redirect("/");
      setUser(next);
    }
    setEnded(false);
    setEpoch((n) => n + 1);
  }

  async function logOut() {
    if (!mayDiscard()) return;
    try {
      await api("POST", "/api/logout");
    } catch (error) {
      return notify(messageOf(error));
    }
    discardUnsaved();
    clearNotices(true);
    redirect("/");
    setUser(null);
  }

  if (user === undefined) {
    return <main className={styles.page}><LoadState what="Taskboard" error={loadError} onRetry={loadUser} /></main>;
  }
  if (user === null) return <AuthScreen onLogin={(next) => { clearNotices(true); setUser(next); }} />;

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1];
  return (
    <>
      <header className={styles.header}>
        <a href="/" onClick={(event) => { event.preventDefault(); navigate("/"); }}>Taskboard</a>
        <span>{user.name}</span>
        <button type="button" onClick={logOut}>Log out</button>
      </header>
      {notices.length > 0 && (
        <div className={styles.notices}>
          {notices.map((notice) => (
            <div key={notice.id} role="alert" className={styles.notice}>
              <span>{notice.text}</span>
              <button type="button" onClick={() => dismiss(notice.id)}>Dismiss</button>
            </div>
          ))}
        </div>
      )}
      {boardId
        ? <BoardScreen key={`${user.id}/${boardId}`} boardId={Number(boardId)} user={user} epoch={epoch} />
        : <BoardsScreen key={user.id} epoch={epoch} />}
      {ended && <SessionEnded onLogin={logBackIn} />}
    </>
  );
}

/**
 * The login screen over the whole page. What is underneath stays as it was, so
 * that typed text is there again after logging in.
 */
function SessionEnded({ onLogin }: { onLogin(user: User): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => { dialog.close(); opener?.focus(); };
  }, []);
  return (
    <dialog ref={ref} aria-label="Log in" className={styles.cover}
      onKeyDown={(event) => { if (event.key === "Escape") event.preventDefault(); }}
      onCancel={(event) => event.preventDefault()}>
      <AuthScreen ended onLogin={onLogin} />
    </dialog>
  );
}
