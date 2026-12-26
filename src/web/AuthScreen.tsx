import { useState, type FormEvent } from 'react';
import { MAX_LENGTH } from '../shared/limits.js';
import { api, messageOf } from './api.js';
import styles from './AuthScreen.module.css';

/** Log in, or sign up: what the signed-out see. */
export function AuthScreen({ onSignedIn }: { onSignedIn: () => void }) {
  const [signingUp, setSigningUp] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError(undefined);
    try {
      await api.post(signingUp ? '/api/signup' : '/api/login', fields);
      onSignedIn();
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  }

  function switchForm() {
    setSigningUp(!signingUp);
    setError(undefined);
  }

  return (
    <main className={styles.screen}>
      <form className={styles.panel} onSubmit={submit}>
        <h1>Taskboard</h1>
        <p className={styles.intro}>{signingUp ? 'Sign up to start a board.' : 'Log in to your boards.'}</p>
        {signingUp && (
          <label>
            Name
            <input name="name" autoComplete="name" maxLength={MAX_LENGTH.name} required />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" maxLength={MAX_LENGTH.email} required />
        </label>
        <label>
          Password
          {signingUp ? (
            <input key="new" name="password" type="password" autoComplete="new-password" minLength={8} required aria-describedby="password-hint" />
          ) : (
            <input key="current" name="password" type="password" autoComplete="current-password" required />
          )}
        </label>
        {signingUp && <small id="password-hint">At least 8 characters.</small>}
        {error && (
          <p role="alert" className={styles.error}>
            {error}
          </p>
        )}
        <button disabled={busy}>{signingUp ? 'Sign up' : 'Log in'}</button>
        <button type="button" className={styles.switch} disabled={busy} onClick={switchForm}>
          {signingUp ? 'I already have an account' : 'Create an account'}
        </button>
      </form>
    </main>
  );
}
