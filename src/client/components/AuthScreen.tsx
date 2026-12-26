import { useState, type FormEvent } from 'react';
import { LIMITS, type User } from '../../shared/types';
import { messageOf, request } from '../api';

export function AuthScreen({ onLogin }: { onLogin: (user: User) => void }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      onLogin(await request<User>('POST', signup ? '/signup' : '/login', fields));
    } catch (err) {
      setError(messageOf(err));
      setBusy(false);
    }
  };

  return (
    <main className="auth">
      <form className="panel" onSubmit={submit}>
        <h1>Taskboard</h1>
        <p className="muted">{signup ? 'Create your account.' : 'Log in to your boards.'}</p>
        {signup && (
          <label>
            Name
            <input name="name" autoComplete="name" required maxLength={LIMITS.userName} />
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
            autoComplete={signup ? 'new-password' : 'current-password'}
            required
            minLength={signup ? LIMITS.passwordMin : undefined}
            maxLength={LIMITS.passwordMax}
          />
          {signup && <small className="muted">At least {LIMITS.passwordMin} characters.</small>}
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button primary" disabled={busy}>{signup ? 'Sign up' : 'Log in'}</button>
        <button
          type="button"
          className="link"
          onClick={() => {
            setSignup(!signup);
            setError('');
          }}
        >
          {signup ? 'I already have an account' : 'New here? Sign up'}
        </button>
      </form>
    </main>
  );
}
