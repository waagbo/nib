import { useState } from "react";
import { Link, navigate } from "./address";
import { api, type User } from "./api";

export function Header({ user, onLogout }: { user: User; onLogout: () => void }) {
  const [error, setError] = useState("");

  async function logOut() {
    setError("");
    try {
      await api("POST", "/logout");
      // Whoever logs in next starts at the front page.
      navigate("/", { replace: true });
      onLogout();
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <>
      <header>
        <Link to="/" className="brand">
          Taskboard
        </Link>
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
    </>
  );
}
