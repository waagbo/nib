import { useState, type FormEvent } from 'react';
import type { LoginBody, SignupBody, User } from '../../shared/api';
import { api, message } from '../api';
import styles from './AuthScreen.module.css';

export function AuthScreen({ onLoggedIn }: { onLoggedIn: (user: User) => void }) {
  const [signingUp, setSigningUp] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const field = (name: string) => String(form.get(name));
    const login: LoginBody = { email: field('email'), password: field('password') };
    setBusy(true);
    setError('');
    try {
      onLoggedIn(
        signingUp
          ? await api<User>('POST', '/api/signup', { name: field('name'), ...login } satisfies SignupBody)
          : await api<User>('POST', '/api/login', login),
      );
    } catch (failure) {
      setError(message(failure));
      setBusy(false);
    }
  }

  return (
    <main className={styles.screen}>
      <p className={styles.brand}>Taskboard</p>
      <div className={styles.panel}>
        <h1>{signingUp ? 'Sign up' : 'Log in'}</h1>
        <form className={styles.form} onSubmit={submit}>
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
              autoComplete={signingUp ? 'new-password' : 'current-password'}
              required
              minLength={signingUp ? 8 : undefined}
              maxLength={1024}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button disabled={busy}>{signingUp ? 'Sign up' : 'Log in'}</button>
        </form>
      </div>
      <button
        type="button"
        className={styles.switch}
        onClick={() => {
          setSigningUp(!signingUp);
          setError('');
        }}
      >
        {signingUp ? 'I have an account' : 'Create an account'}
      </button>
    </main>
  );
}
