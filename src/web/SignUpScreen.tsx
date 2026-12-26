import { useState, type FormEvent } from 'react';
import { api, ApiError } from './api.js';
import styles from './SignUpScreen.module.css';

export function SignUpScreen({ onSignedUp }: { onSignedUp: () => void }) {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(undefined);
    try {
      await api.post('/api/signup', fields);
      onSignedUp();
    } catch (failure) {
      setError(failure instanceof ApiError ? failure.message : 'something went wrong');
      setBusy(false);
    }
  }

  return (
    <main className={styles.screen}>
      <form className={styles.panel} onSubmit={submit}>
        <h1>Taskboard</h1>
        <p className={styles.intro}>Sign up to start a board.</p>
        <label>
          Name
          <input name="name" autoComplete="name" required />
        </label>
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password
          <input name="password" type="password" autoComplete="new-password" minLength={8} required aria-describedby="password-hint" />
        </label>
        <small id="password-hint">At least 8 characters.</small>
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <button disabled={busy}>Sign up</button>
      </form>
    </main>
  );
}
