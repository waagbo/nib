import { useState } from "react";
import { LIMITS, type User } from "../shared/types";
import { api } from "./api";
import { ErrorText, useSubmit } from "./ui";

export function AuthPage({ onLogin }: { onLogin: (user: User) => void }) {
  const [signingUp, setSigningUp] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit(async () => {
    const body = signingUp ? { name, email, password } : { email, password };
    onLogin(await api<User>("POST", signingUp ? "/signup" : "/login", body));
  });

  return (
    <main className="auth">
      <h1>Taskboard</h1>
      {/* The key drops the error message when switching between the two. */}
      <form key={String(signingUp)} className="panel" onSubmit={submit}>
        <h2>{signingUp ? "Sign up" : "Log in"}</h2>
        {signingUp && (
          <label>
            Name
            <input required autoComplete="name" maxLength={LIMITS.name} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        <label>
          Email
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input
            type="password"
            required
            autoComplete={signingUp ? "new-password" : "current-password"}
            minLength={signingUp ? LIMITS.passwordMin : undefined}
            maxLength={LIMITS.passwordMax}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {signingUp && <small>At least {LIMITS.passwordMin} characters.</small>}
        </label>
        <ErrorText>{error}</ErrorText>
        <button type="submit" className="primary" disabled={busy}>
          {signingUp ? "Sign up" : "Log in"}
        </button>
      </form>
      <button type="button" className="link" onClick={() => setSigningUp(!signingUp)}>
        {signingUp ? "Have an account? Log in" : "New here? Sign up"}
      </button>
    </main>
  );
}
