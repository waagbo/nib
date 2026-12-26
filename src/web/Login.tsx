import { useState, type FormEvent } from 'react';
import type { User } from '../shared/types';
import { api, message } from './api';

/** `again` is for someone whose login ended: they can only log in. */
export function Login({ onUser, again }: { onUser: (user: User) => void; again?: boolean }) {
  const [signingUp, setSigningUp] = useState(false);
  const [fields, setFields] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onUser(await api<User>('POST', signingUp ? '/signup' : '/login', fields));
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  const field = (name: keyof typeof fields, label: string, type: string, autoComplete: string) => (
    <label>
      {label}
      <input type={type} autoComplete={autoComplete} value={fields[name]} onChange={(e) => setFields({ ...fields, [name]: e.target.value })} />
    </label>
  );

  return (
    <main className="login">
      <h1>{signingUp ? 'Sign up' : 'Log in'}</h1>
      {again && <p>Your login has ended. Log in to go on. What you typed is still here.</p>}
      <form onSubmit={submit} noValidate>
        {signingUp && field('name', 'Name', 'text', 'name')}
        {field('email', 'Email', 'email', 'email')}
        {field('password', 'Password', 'password', signingUp ? 'new-password' : 'current-password')}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{signingUp ? 'Sign up' : 'Log in'}</button>
      </form>
      {!again && (
        <button type="button" className="link" onClick={() => (setSigningUp(!signingUp), setError(''))}>
          {signingUp ? 'Log in instead' : 'Sign up instead'}
        </button>
      )}
    </main>
  );
}
