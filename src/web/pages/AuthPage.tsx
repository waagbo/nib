import { useState, type FormEvent } from 'react';
import { LIMITS, type User } from '../../shared/types';
import { api, messageOf } from '../api';
import styles from './AuthPage.module.css';

function useSubmit(path: '/login' | '/signup', onLogin: (user: User) => void) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(await api<User>('POST', path, Object.fromEntries(new FormData(event.currentTarget))));
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setBusy(false);
    }
  }
  return { error, busy, submit };
}

function Fields({ signup }: { signup?: boolean }) {
  return (
    <>
      {signup && (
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
          autoComplete={signup ? 'new-password' : 'current-password'}
          required
          minLength={signup ? LIMITS.passwordMin : undefined}
        />
      </label>
    </>
  );
}

export function LoginForm({ onLogin }: { onLogin: (user: User) => void }) {
  const { error, busy, submit } = useSubmit('/login', onLogin);
  return (
    <form className="stack" onSubmit={submit}>
      <Fields />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>Log in</button>
    </form>
  );
}

function SignupForm({ onLogin }: { onLogin: (user: User) => void }) {
  const { error, busy, submit } = useSubmit('/signup', onLogin);
  return (
    <form className="stack" onSubmit={submit}>
      <Fields signup />
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>Sign up</button>
    </form>
  );
}

export function AuthPage({ onLogin }: { onLogin: (user: User) => void }) {
  const [signup, setSignup] = useState(false);
  return (
    <main className={styles.page}>
      <div className={`${styles.card} stack`}>
        <h1>Taskboard</h1>
        <h2>{signup ? 'Create an account' : 'Log in'}</h2>
        {signup ? <SignupForm onLogin={onLogin} /> : <LoginForm onLogin={onLogin} />}
        <button onClick={() => setSignup(!signup)}>
          {signup ? 'I already have an account' : 'Create an account'}
        </button>
      </div>
    </main>
  );
}
