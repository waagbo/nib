import { Fragment, useCallback, useEffect, useState } from "react";
import { api, ApiError, messageOf, onSessionEnded, type User } from "./api.js";
import { BoardScreen } from "./BoardScreen.js";
import { LoginScreen } from "./LoginScreen.js";
import { MyBoardsScreen } from "./MyBoardsScreen.js";
import { useOpenIds } from "./route.js";
import { TopBar } from "./TopBar.js";

type Session = { state: "loading" } | { state: "failed"; message: string } | { state: "out" } | { state: "in"; user: User };

export function App() {
  const [session, setSession] = useState<Session>({ state: "loading" });

  const { boardId, cardId } = useOpenIds();

  const load = useCallback(async () => {
    try {
      setSession({ state: "in", user: await api.me() });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setSession({ state: "out" });
      // A failed check must not throw away a screen that is already showing.
      else setSession((current) => (current.state === "in" ? current : { state: "failed", message: messageOf(error) }));
    }
  }, []);

  useEffect(() => {
    onSessionEnded(() => setSession({ state: "out" }));
    void load();
  }, [load]);

  // A login can end while the tab is in the background (expiry, or log out in another tab).
  const loggedIn = session.state === "in";
  useEffect(() => {
    if (!loggedIn) return;
    const check = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [loggedIn, load]);

  switch (session.state) {
    case "loading":
      return <p className="notice">Loading…</p>;
    case "failed":
      return (
        <div className="notice">
          <p className="error" role="alert">
            {session.message}
          </p>
          <button onClick={() => void load()}>Try again</button>
        </div>
      );
    case "out":
      return <LoginScreen onLoggedIn={(user) => setSession({ state: "in", user })} />;
    case "in":
      // Keyed by User and Board, so that nothing from one is ever shown for another.
      return (
        <Fragment key={session.user.id}>
          <TopBar
            user={session.user}
            onLoggedOut={() => {
              // The next User of this device starts at their own front page.
              location.hash = "";
              setSession({ state: "out" });
            }}
          />
          {boardId ? <BoardScreen key={boardId} boardId={boardId} cardId={cardId} user={session.user} /> : <MyBoardsScreen />}
        </Fragment>
      );
  }
}
