import { useState, type FormEvent } from "react";
import type { User } from "../shared/types";
import { api, messageOf } from "./api";
import ui from "./ui.module.css";

export function AuthForm({ title, onLogin }: { title?: string; onLogin: (user: User) => void }) {
  const [signingUp, setSigningUp] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      onLogin(await api<User>("POST", signingUp ? "/api/signup" : "/api/login", fields));
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  }

  return (
    <form className={ui.stack} onSubmit={submit}>
      <h1>{title ?? (signingUp ? "Sign up for Taskboard" : "Log in to Taskboard")}</h1>
      {signingUp && (
        <label>
          Name
          <input name="name" autoComplete="name" required maxLength={100} />
        </label>
      )}
      <label>
        Email
        <input name="email" type="email" autoComplete="email" required maxLength={254} />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          autoComplete={signingUp ? "new-password" : "current-password"}
          required
          minLength={signingUp ? 8 : undefined}
        />
      </label>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
      <button type="submit" disabled={busy}>
        {signingUp ? "Sign up" : "Log in"}
      </button>
      <button
        type="button"
        onClick={() => {
          setSigningUp(!signingUp);
          setError("");
        }}
      >
        {signingUp ? "I have an account" : "Create an account"}
      </button>
    </form>
  );
}
