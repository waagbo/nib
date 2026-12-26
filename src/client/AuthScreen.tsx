import { useState, type SubmitEvent } from "react";
import { api, type User } from "./api";

export function AuthScreen({ onLogin }: { onLogin: (user: User) => void }) {
  const [signingUp, setSigningUp] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      onLogin(
        signingUp
          ? await api<User>("POST", "/signup", { name, email, password })
          : await api<User>("POST", "/login", { email, password }),
      );
    } catch (failure) {
      setError((failure as Error).message);
      setBusy(false);
    }
  }

  function switchMode() {
    setSigningUp(!signingUp);
    setError("");
  }

  return (
    <main className="auth">
      <p className="brand">Taskboard</p>
      <h1>{signingUp ? "Sign up" : "Log in"}</h1>
      {/* noValidate: the server checks the details, so every problem is shown the same way. */}
      <form onSubmit={submit} noValidate>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {signingUp && (
          <label>
            Name
            <input autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <label>
          Email
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete={signingUp ? "new-password" : "current-password"}
            aria-describedby={signingUp ? "password-hint" : undefined}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {signingUp && (
          <small id="password-hint">At least 8 characters</small>
        )}
        <button type="submit" disabled={busy}>
          {signingUp ? "Create account" : "Log in"}
        </button>
      </form>
      <p className="switch">
        {signingUp ? "Already have an account?" : "New to Taskboard?"}{" "}
        <button type="button" className="link" onClick={switchMode} disabled={busy}>
          {signingUp ? "Log in" : "Sign up"}
        </button>
      </p>
    </main>
  );
}
