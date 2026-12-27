import { useEffect, useState } from "react";
import type { User } from "../../shared/types.js";
import { api, type ApiError } from "../api.js";
import { Link, usePath } from "../router.js";

const screens = {
  login: {
    title: "Log in",
    saving: "Logging in…",
    path: "/api/login",
    // A login that went unanswered saved nothing worth a warning.
    ifUnsure: "",
    other: { question: "No account yet?", link: "Sign up", to: "/signup" },
    fields: [
      { name: "email", label: "Email", type: "email", autoComplete: "email" },
      { name: "password", label: "Password", type: "password", autoComplete: "current-password" },
    ],
  },
  signUp: {
    title: "Sign up",
    saving: "Signing up…",
    path: "/api/signup",
    ifUnsure: "Your account may have been created.",
    other: { question: "Have an account?", link: "Log in", to: "/" },
    fields: [
      { name: "name", label: "Name", type: "text", autoComplete: "name" },
      { name: "email", label: "Email", type: "email", autoComplete: "email" },
      { name: "password", label: "Password", type: "password", autoComplete: "new-password" },
    ],
  },
} as const;

const empty = { name: "", email: "", password: "" };

interface Props {
  notice: string;
  onSignedIn: (user: User) => void;
}

/** The login and sign-up screens. What is typed on one is there on the other. */
export function SignedOut({ notice, onSignedIn }: Props) {
  const screen = usePath() === "/signup" ? "signUp" : "login";
  const { title, saving: savingLabel, path, ifUnsure, other, fields } = screens[screen];
  const [values, setValues] = useState(empty);
  // Kept for both screens, so that a change of screen during a request neither
  // loses its failure nor allows a second one.
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => setError(""), [screen]);

  async function submit() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      onSignedIn(await api<User>("POST", path, values));
    } catch (failure) {
      const { message, maybeSaved } = failure as ApiError;
      setError(maybeSaved && ifUnsure ? `${message} ${ifUnsure}` : message);
      setSaving(false);
    }
  }

  return (
    <main>
      <h1>{title}</h1>
      {notice && <p>{notice}</p>}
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
        <button disabled={saving}>{saving ? savingLabel : title}</button>
      </form>
      <p>
        {other.question} {saving ? other.link : <Link to={other.to}>{other.link}</Link>}
      </p>
    </main>
  );
}
