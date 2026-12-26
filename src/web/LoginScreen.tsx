import { useState, type FormEvent } from 'react';
import type { User } from '../shared/types.js';
import { messageOf, request } from './api.js';

export function LoginScreen({ sessionEnded, onLogin }: { sessionEnded: boolean; onLogin: (user: User) => void }) {
  const [signingUp, setSigningUp] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const body = signingUp ? { name, email, password } : { email, password };
      onLogin(await request<User>('POST', signingUp ? '/api/signup' : '/api/login', body));
    } catch (caught) {
      setError(messageOf(caught));
      setBusy(false);
    }
  }

  return (
    <main className="login">
      {sessionEnded && <p className="notice">Your session has ended. Log in again.</p>}
      <h1>{signingUp ? 'Sign up' : 'Log in'}</h1>
      <form onSubmit={submit}>
        {signingUp && (
          <label>
            Name
            <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required />
          </label>
        )}
        <label>
          Email
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
          />
        </label>
        <label>
          Password
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={signingUp ? 'new-password' : 'current-password'}
            required
          />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <button disabled={busy}>{signingUp ? 'Sign up' : 'Log in'}</button>
      </form>
      <button
        type="button"
        className="switch"
        onClick={() => {
          setSigningUp(!signingUp);
          setError(undefined);
        }}
      >
        {signingUp ? 'Already signed up? Log in' : 'New here? Sign up'}
      </button>
    </main>
  );
}
