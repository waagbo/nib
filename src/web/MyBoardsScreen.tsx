import { useState } from "react";
import { api, messageOf, type User } from "./api.js";

export function MyBoardsScreen({ user, onLoggedOut }: { user: User; onLoggedOut: () => void }) {
  const [error, setError] = useState("");

  async function logOut() {
    setError("");
    try {
      await api.logOut();
      onLoggedOut();
    } catch (error) {
      setError(`You are still logged in. ${messageOf(error)}`);
    }
  }

  return (
    <>
      <header className="topbar">
        <strong>Taskboard</strong>
        <span className="who">{user.name}</span>
        <button onClick={() => void logOut()}>Log out</button>
      </header>
      <main className="page">
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <h1>My boards</h1>
        <p>You have no boards yet.</p>
      </main>
    </>
  );
}
