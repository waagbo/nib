import { useState, type FormEvent } from 'react';
import { api, type User } from './api.ts';

export function AuthScreen({ onLogin }: { onLogin: (user: User) => void }) {
  const [signup, setSignup] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try {
      onLogin(await api<User>('POST', signup ? '/signup' : '/login', fields));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main className="auth">
      <h1>Taskboard</h1>
      <form onSubmit={submit}>
        {signup && <label>Name <input name="name" autoComplete="name" maxLength={100} required /></label>}
        <label>Email <input name="email" type="email" autoComplete="email" maxLength={254} required /></label>
        <label>Password <input name="password" type="password" required minLength={signup ? 8 : undefined}
          autoComplete={signup ? 'new-password' : 'current-password'} /></label>
        {error && <p role="alert">{error}</p>}
        <button type="submit">{signup ? 'Sign up' : 'Log in'}</button>
      </form>
      <button type="button" className="link" onClick={() => { setSignup(!signup); setError(''); }}>
        {signup ? 'I have an account' : 'Create an account'}
      </button>
    </main>
  );
}
