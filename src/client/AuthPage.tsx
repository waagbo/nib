import { useState, type FormEvent } from 'react';
import { LIMITS, type User } from '../shared/types';
import { api, messageOf } from './api';

export function AuthPage({ onLogin }: { onLogin: (user: User) => void }) {
  const [signingUp, setSigningUp] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      onLogin(await api<User>('POST', signingUp ? '/signup' : '/login', fields));
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <h1>Taskboard</h1>
      <form onSubmit={submit} className="panel">
        <h2>{signingUp ? 'Sign up' : 'Log in'}</h2>
        {signingUp && (
          <label>
            Name
            <input name="name" autoComplete="name" required maxLength={LIMITS.name} />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required maxLength={LIMITS.email} />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={signingUp ? 'new-password' : 'current-password'}
            required
            minLength={signingUp ? LIMITS.passwordMin : undefined}
            maxLength={LIMITS.passwordMax}
          />
        </label>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {signingUp ? 'Create account' : 'Log in'}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setSigningUp(!signingUp);
            setError('');
          }}
        >
          {signingUp ? 'I already have an account' : 'New here? Sign up'}
        </button>
      </form>
    </main>
  );
}
