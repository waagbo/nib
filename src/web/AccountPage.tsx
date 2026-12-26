import { useState, type FormEvent } from 'react';
import type { User } from '../shared/api';
import { api, messageOf } from './api';
import styles from './AccountPage.module.css';

/** The screen to log in or to sign up. */
export function AccountPage({ onLogin }: { onLogin: (user: User) => void }) {
  const [signingUp, setSigningUp] = useState(false);
  const [error, setError] = useState('');
  const action = signingUp ? 'Sign up' : 'Log in';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const body = Object.fromEntries(new FormData(event.currentTarget));
    try {
      onLogin(await api<User>('POST', signingUp ? '/api/signup' : '/api/login', body));
    } catch (e) {
      setError(messageOf(e));
    }
  }

  function switchForm() {
    setSigningUp(!signingUp);
    setError('');
  }

  return (
    <main className={styles.page}>
      <h1>{action}</h1>
      <form className={styles.form} onSubmit={submit}>
        {signingUp && (
          <label>
            Name <input name="name" autoComplete="name" required />
          </label>
        )}
        <label>
          Email <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password{' '}
          <input
            name="password"
            type="password"
            autoComplete={signingUp ? 'new-password' : 'current-password'}
            required
            minLength={signingUp ? 8 : undefined}
          />
        </label>
        <button>{action}</button>
      </form>
      {error && <p role="alert">{error}</p>}
      <p>
        {signingUp ? 'Do you have an account?' : 'Are you new here?'}{' '}
        <button type="button" onClick={switchForm}>
          {signingUp ? 'Log in with it' : 'Create an account'}
        </button>
      </p>
    </main>
  );
}
