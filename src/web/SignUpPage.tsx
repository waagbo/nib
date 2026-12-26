import { useState, type FormEvent } from 'react';
import type { SignupBody, User } from '../shared/api';
import { api, messageOf } from './api';
import styles from './SignUpPage.module.css';

export function SignUpPage({ onSignUp }: { onSignUp: (user: User) => void }) {
  const [error, setError] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget)) as unknown as SignupBody;
    try {
      onSignUp(await api<User>('POST', '/api/signup', body));
    } catch (e) {
      setError(messageOf(e));
    }
  }

  return (
    <main>
      <h1>Sign up</h1>
      <form className={styles.form} onSubmit={submit}>
        <label>
          Name <input name="name" autoComplete="name" required />
        </label>
        <label>
          Email <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Password <input name="password" type="password" autoComplete="new-password" required minLength={8} />
        </label>
        <button>Sign up</button>
      </form>
      {error && <p role="alert">{error}</p>}
    </main>
  );
}
