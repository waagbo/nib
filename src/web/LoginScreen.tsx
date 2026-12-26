import { useState, type FormEvent } from "react";
import { api, messageOf, type User } from "./api.js";

export function LoginScreen({ onLoggedIn }: { onLoggedIn: (user: User) => void }) {
  const [signingUp, setSigningUp] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      onLoggedIn(await (signingUp ? api.signUp({ name, email, password }) : api.logIn({ email, password })));
    } catch (error) {
      setError(messageOf(error));
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <h1>Taskboard</h1>
      <form className="panel" onSubmit={submit} noValidate>
        <h2>{signingUp ? "Sign up" : "Log in"}</h2>
        {signingUp && (
          <label>
            Name
            <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </label>
        )}
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            autoCapitalize="none"
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={signingUp ? "new-password" : "current-password"}
          />
          {signingUp && <small>At least 8 characters</small>}
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy}>
          {signingUp ? "Sign up" : "Log in"}
        </button>
        <button
          type="button"
          className="link"
          disabled={busy}
          onClick={() => {
            setSigningUp(!signingUp);
            setError("");
          }}
        >
          {signingUp ? "Already signed up? Log in" : "New here? Sign up"}
        </button>
      </form>
    </main>
  );
}
