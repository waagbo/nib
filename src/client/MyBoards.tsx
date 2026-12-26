import { useState } from "react";
import { api, type User } from "./api";

export function MyBoards({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [error, setError] = useState("");

  async function logOut() {
    setError("");
    try {
      await api("POST", "/logout");
      onLogout();
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <>
      <header>
        <span className="brand">Taskboard</span>
        <span className="who">{user.name}</span>
        <button type="button" className="quiet" onClick={logOut}>
          Log out
        </button>
      </header>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      <main>
        <h1>My boards</h1>
      </main>
    </>
  );
}
