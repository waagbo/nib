import { useState } from "react";
import type { User } from "../../shared/types.js";
import { api, type ApiError } from "../api.js";

const fields = [
  { name: "name", label: "Name", type: "text", autoComplete: "name" },
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  { name: "password", label: "Password", type: "password", autoComplete: "new-password" },
] as const;

export function SignUp({ onSignedUp }: { onSignedUp: (user: User) => void }) {
  const [values, setValues] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    setError("");
    try {
      onSignedUp(await api<User>("POST", "/api/signup", values));
    } catch (failure) {
      const { message, maybeSaved } = failure as ApiError;
      setError(maybeSaved ? `${message} Your account may have been created.` : message);
      setSaving(false);
    }
  }

  return (
    <main>
      <h1>Sign up</h1>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {fields.map(({ name, label, type, autoComplete }) => (
          <label key={name}>
            {label}
            <input
              type={type}
              autoComplete={autoComplete}
              value={values[name]}
              onChange={(event) => setValues({ ...values, [name]: event.target.value })}
            />
          </label>
        ))}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button disabled={saving}>{saving ? "Signing up…" : "Sign up"}</button>
      </form>
    </main>
  );
}
