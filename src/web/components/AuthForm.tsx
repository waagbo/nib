import { useState, type FormEvent } from 'react';
import { LIMITS, type User } from '../../shared/types';
import { api, message } from '../api';
import styles from './AuthForm.module.css';

export function AuthForm(props: { onDone: (user: User) => void; email?: string; loginOnly?: boolean }) {
  const [signingUp, setSigningUp] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState(props.email ?? '');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user = signingUp
        ? await api<User>('POST', '/signup', { name, email, password })
        : await api<User>('POST', '/login', { email, password });
      props.onDone(user);
    } catch (problem) {
      setError(message(problem));
      setBusy(false);
    }
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <h1>{signingUp ? 'Sign up' : 'Log in'}</h1>
      {signingUp && (
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.name} required autoComplete="name" />
        </label>
      )}
      <label>
        Email
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
      </label>
      <label>
        Password
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          minLength={signingUp ? LIMITS.passwordMin : undefined}
          autoComplete={signingUp ? 'new-password' : 'current-password'}
        />
      </label>
      {signingUp && <small>At least {LIMITS.passwordMin} characters.</small>}
      {error && <p role="alert">{error}</p>}
      <button className="primary" disabled={busy}>
        {signingUp ? 'Create account' : 'Log in'}
      </button>
      {!props.loginOnly && (
        <button
          type="button"
          className="link"
          onClick={() => {
            setSigningUp(!signingUp);
            setError('');
          }}
        >
          {signingUp ? 'I already have an account' : 'Sign up for a new account'}
        </button>
      )}
    </form>
  );
}
