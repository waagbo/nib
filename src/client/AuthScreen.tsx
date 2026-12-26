import { useId, useState } from "react";
import type { User } from "../shared/types.js";
import { api } from "./api.js";
import { useSubmit } from "./ui.js";
import styles from "./ui.module.css";

export function AuthScreen({ onLogin, ended = false }: { onLogin(user: User): void; ended?: boolean }) {
  const [signingUp, setSigningUp] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit();
  const id = useId();
  const action = signingUp ? "Sign up" : "Log in";
  const field = (label: string, value: string, set: (v: string) => void, type: string, autoComplete: string) => (
    <>
      <label htmlFor={id + label}>{label}</label>
      <input id={id + label} type={type} value={value} autoComplete={autoComplete}
        onChange={(event) => set(event.target.value)} />
    </>
  );
  return (
    <main className={styles.auth}>
      <h1 tabIndex={-1}>{action}</h1>
      {ended && <p role="status">Your login has ended. Log in again to continue.</p>}
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit(async () => {
            const body = signingUp ? { name, email, password } : { email, password };
            onLogin(await api<User>("POST", signingUp ? "/api/signup" : "/api/login", body));
          });
        }}
      >
        {signingUp && field("Name", name, setName, "text", "name")}
        {field("Email", email, setEmail, "email", "email")}
        {field("Password", password, setPassword, "password", signingUp ? "new-password" : "current-password")}
        {error && <p role="alert" className="error">{error}</p>}
        <button type="submit" className="primary" disabled={busy}>{busy ? "Please wait…" : action}</button>
      </form>
      <button type="button" className="quiet" onClick={() => setSigningUp(!signingUp)}>
        {signingUp ? "I have an account" : "Create an account"}
      </button>
    </main>
  );
}
