import { type FormEvent, useState } from 'react';
import { api } from './api.ts';
import styles from './Auth.module.css';
import { Link } from './router.tsx';
import type { User } from './types.ts';

export function Auth({ signingUp, done }: { signingUp: boolean; done: (user: User) => void }) {
  const [fields, setFields] = useState({ name: '', email: '', password: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError('');
    const { name, email, password } = fields;
    try {
      done(
        signingUp
          ? await api<User>('POST', '/signup', { name, email, password })
          : await api<User>('POST', '/login', { email, password }),
      );
    } catch (failure) {
      setError((failure as Error).message);
      setSaving(false);
    }
  }

  const field = (key: keyof typeof fields, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label>
      {label}
      <input
        {...props}
        required
        value={fields[key]}
        readOnly={saving}
        onChange={(event) => setFields({ ...fields, [key]: event.target.value })}
      />
    </label>
  );

  const title = signingUp ? 'Sign up' : 'Log in';
  return (
    <main className={styles.auth}>
      <h1>{title}</h1>
      <form onSubmit={submit}>
        {signingUp && field('name', 'Name', { autoComplete: 'name', maxLength: 100 })}
        {field('email', 'Email', { type: 'email', autoComplete: 'email', maxLength: 254 })}
        {field('password', 'Password', {
          type: 'password',
          autoComplete: signingUp ? 'new-password' : 'current-password',
          // Only a new password is held to the rules; the server judges the rest.
          // No maxLength: it would cut a pasted password without a word.
          ...(signingUp && { minLength: 8 }),
        })}
        <button disabled={saving}>{saving ? 'One moment…' : title}</button>
        {error && <p role="alert">{error}</p>}
      </form>
      <p>
        {signingUp ? (
          <>
            Already signed up? <Link to="/login">Log in</Link>
          </>
        ) : (
          <>
            New here? <Link to="/signup">Sign up</Link>
          </>
        )}
      </p>
    </main>
  );
}
