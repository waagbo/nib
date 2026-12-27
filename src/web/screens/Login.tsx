import type { User } from '../../shared/api.js';
import { request } from '../api.js';
import { useForm } from '../forms.js';
import { startUserSession, session } from '../session.js';
import { FormError } from '../states.js';

export function Login({ ended }: { ended: boolean }) {
  const form = useForm('login', async ({ email, password }) => {
    startUserSession(await request<User>('POST', '/api/login', { email, password }));
  });
  return (
    <main className="entry">
      <h1>Log in</h1>
      {ended && <p>Your session has ended. Log in again.</p>}
      <form onSubmit={form.submit} noValidate>
        <p>
          <label>
            Email <input {...form.input('email')} type="email" autoComplete="email" />
          </label>
        </p>
        <p>
          <label>
            Password <input {...form.input('password')} type="password" autoComplete="current-password" />
          </label>
        </p>
        <button disabled={form.saving}>{form.saving ? 'Logging in…' : 'Log in'}</button>
        <FormError message={form.error} />
      </form>
      <p>
        <button type="button" disabled={form.saving} onClick={() => session.set({ entry: 'signup' })}>
          Sign up instead
        </button>
      </p>
    </main>
  );
}
