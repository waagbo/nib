import { useState } from "react";
import type { User } from "../../shared/types.js";
import { api, type ApiError } from "../api.js";
import { Link, usePath } from "../router.js";

const screens = {
  login: {
    title: "Log in",
    saving: "Logging in…",
    path: "/api/login",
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
  /** A session ran out while the app was open. */
  sessionEnded: boolean;
  onSignedIn: (user: User) => void;
}

/** The login and sign-up screens. What is typed on one is there on the other. */
export function SignedOut(props: Props) {
  const [values, setValues] = useState(empty);
  const screen = usePath() === "/signup" ? "signUp" : "login";
  return <AccountForm key={screen} screen={screen} values={values} onChange={setValues} {...props} />;
}

interface FormProps extends Props {
  screen: keyof typeof screens;
  values: typeof empty;
  onChange: (values: typeof empty) => void;
}

function AccountForm({ screen, values, onChange, sessionEnded, onSignedIn }: FormProps) {
  const { title, saving: savingLabel, path, other, fields } = screens[screen];
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    setSaving(true);
    setError("");
    try {
      onSignedIn(await api<User>("POST", path, values));
    } catch (failure) {
      const { message, maybeSaved } = failure as ApiError;
      // A login that went unanswered saved nothing worth a warning.
      setError(maybeSaved && screen === "signUp" ? `${message} Your account may have been created.` : message);
      setSaving(false);
    }
  }

  return (
    <main>
      <h1>{title}</h1>
      {sessionEnded && <p>Your session has ended. Log in again.</p>}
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
              onChange={(event) => onChange({ ...values, [name]: event.target.value })}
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
        {other.question} <Link to={other.to}>{other.link}</Link>
      </p>
    </main>
  );
}
