import { useState } from "react";
import { api, messageOf, type User } from "./api.js";

export function TopBar({ user, onLoggedOut }: { user: User; onLoggedOut: () => void }) {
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
        <a className="brand" href="#/">
          Taskboard
        </a>
        <span className="who">{user.name}</span>
        <button onClick={() => void logOut()}>Log out</button>
      </header>
      {error && (
        <p className="error banner" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
