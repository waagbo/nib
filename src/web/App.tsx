import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type User } from "./api.js";
import { AuthScreen } from "./AuthScreen.js";

type State =
  | { screen: "loading" }
  | { screen: "unreachable"; error: string }
  | { screen: "auth"; notice?: string }
  | { screen: "boards"; user: User };

const SESSION_ENDED = "Your session has ended. Log in again to continue.";

// The cookie is hidden from scripts, so remember here that we were logged in. After a reload
// that is how an ended session is told apart from a visitor who never logged in.
const REMEMBER = "taskboard:logged-in";

export function App() {
  const [state, setState] = useState<State>({ screen: "loading" });
  const [error, setError] = useState("");

  const showBoards = useCallback((user: User) => {
    localStorage.setItem(REMEMBER, "yes");
    setError("");
    setState({ screen: "boards", user });
  }, []);

  const showAuth = useCallback((sessionEnded: boolean) => {
    localStorage.removeItem(REMEMBER);
    setState({ screen: "auth", notice: sessionEnded ? SESSION_ENDED : undefined });
  }, []);

  const load = useCallback(async () => {
    setState({ screen: "loading" });
    try {
      showBoards(await api<User>("GET", "/api/me"));
    } catch (failure) {
      const { status, message } = failure as ApiError;
      if (status === 401) showAuth(localStorage.getItem(REMEMBER) !== null);
      else setState({ screen: "unreachable", error: message });
    }
  }, [showBoards, showAuth]);

  useEffect(() => void load(), [load]);

  // The session may have ended while the tab was in the background.
  const loggedIn = state.screen === "boards";
  useEffect(() => {
    if (!loggedIn) return;
    // An answer that arrives after logging out must not bring the User back.
    let stale = false;
    const check = async () => {
      try {
        const user = await api<User>("GET", "/api/me");
        if (!stale) showBoards(user);
      } catch (failure) {
        if (stale) return;
        const { status, message } = failure as ApiError;
        if (status === 401) showAuth(true);
        else setError(message);
      }
    };
    window.addEventListener("focus", check);
    return () => {
      stale = true;
      window.removeEventListener("focus", check);
    };
  }, [loggedIn, showBoards, showAuth]);

  async function logOut() {
    setError("");
    try {
      await api("POST", "/api/logout");
    } catch (failure) {
      // 401 means the session is already gone, which is what was asked for.
      const { status, message } = failure as ApiError;
      if (status !== 401) return setError(message);
    }
    showAuth(false);
  }

  switch (state.screen) {
    case "loading":
      return <p className="status">Loading…</p>;
    case "unreachable":
      return (
        <div className="status">
          <p role="alert">{state.error}</p>
          <button onClick={load}>Try again</button>
        </div>
      );
    case "auth":
      return <AuthScreen notice={state.notice} onLoggedIn={showBoards} />;
    case "boards":
      return (
        <>
          <header className="topbar">
            <strong>Taskboard</strong>
            <span className="who">{state.user.name}</span>
            <button className="quiet" onClick={logOut}>
              Log out
            </button>
          </header>
          <main className="page">
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <h1>My boards</h1>
          </main>
        </>
      );
  }
}
