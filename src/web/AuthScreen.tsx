import { useState, type FormEvent } from "react";
import { api, type ApiError, type User } from "./api.js";

export function AuthScreen({ notice, onLoggedIn }: { notice?: string; onLoggedIn: (user: User) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signingUp = mode === "signup";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = signingUp ? { name, email, password } : { email, password };
      onLoggedIn(await api<User>("POST", `/api/${mode}`, body));
    } catch (failure) {
      setError((failure as ApiError).message);
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <h1>Taskboard</h1>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {/* noValidate: the server's messages are the ones shown, the same in every browser. */}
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
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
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
        <button disabled={busy}>{signingUp ? "Sign up" : "Log in"}</button>
      </form>
      <p>
        {signingUp ? "Already signed up?" : "New here?"}{" "}
        <button
          className="link"
          onClick={() => {
            setMode(signingUp ? "login" : "signup");
            setError("");
          }}
        >
          {signingUp ? "Log in" : "Sign up"}
        </button>
      </p>
    </main>
  );
}
