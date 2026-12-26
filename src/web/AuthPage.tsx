import { useState, type FormEvent } from "react";
import { limits, type User } from "../shared/types.js";
import { api, message } from "./api.js";

export function AuthPage({ onLogin }: { onLogin: (user: User) => void }) {
  const [signingUp, setSigningUp] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      onLogin(await api<User>("POST", signingUp ? "/signup" : "/login", fields));
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <form className="panel" onSubmit={submit}>
        <h1>Taskboard</h1>
        <h2>{signingUp ? "Sign up" : "Log in"}</h2>
        {signingUp && (
          <label>
            Name
            <input name="name" required maxLength={limits.name} autoComplete="name" />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" required maxLength={limits.email} autoComplete="email" />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            required
            minLength={signingUp ? limits.passwordMin : undefined}
            maxLength={limits.passwordMax}
            autoComplete={signingUp ? "new-password" : "current-password"}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button disabled={busy}>{signingUp ? "Create account" : "Log in"}</button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setSigningUp(!signingUp);
            setError("");
          }}
        >
          {signingUp ? "I already have an account" : "New here? Sign up"}
        </button>
      </form>
    </main>
  );
}
