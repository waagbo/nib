import { useCallback, useEffect, useState } from "react";
import { api, ApiError, type User } from "./api.js";
import { AuthScreen } from "./AuthScreen.js";

type State =
  | { screen: "loading" }
  | { screen: "unreachable"; error: string }
  | { screen: "auth"; notice?: string }
  | { screen: "boards"; user: User };

const SESSION_ENDED = "Your session has ended. Log in again to continue.";

export function App() {
  const [state, setState] = useState<State>({ screen: "loading" });
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setState({ screen: "loading" });
    try {
      setState({ screen: "boards", user: await api<User>("GET", "/api/me") });
    } catch (failure) {
      const { status, message } = failure as ApiError;
      setState(status === 401 ? { screen: "auth" } : { screen: "unreachable", error: message });
    }
  }, []);

  useEffect(() => void load(), [load]);

  // The session may have ended while the tab was in the background.
  const loggedIn = state.screen === "boards";
  useEffect(() => {
    if (!loggedIn) return;
    const check = async () => {
      try {
        const user = await api<User>("GET", "/api/me");
        setState({ screen: "boards", user });
        setError("");
      } catch (failure) {
        const { status, message } = failure as ApiError;
        if (status === 401) setState({ screen: "auth", notice: SESSION_ENDED });
        else setError(message);
      }
    };
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  }, [loggedIn]);

  async function logOut() {
    setError("");
    try {
      await api("POST", "/api/logout");
    } catch (failure) {
      // 401 means the session is already gone, which is what was asked for.
      const { status, message } = failure as ApiError;
      if (status !== 401) return setError(message);
    }
    setState({ screen: "auth" });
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
      return (
        <AuthScreen
          notice={state.notice}
          onLoggedIn={(user) => {
            setError("");
            setState({ screen: "boards", user });
          }}
        />
      );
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
