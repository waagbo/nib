import type { User } from '../../shared/api.js';
import { request } from '../api.js';
import { useForm } from '../forms.js';
import { startUserSession, session } from '../session.js';
import { FormError } from '../states.js';

export function SignUp() {
  const form = useForm('signup', async ({ name, email, password }) => {
    startUserSession(await request<User>('POST', '/api/signup', { name, email, password }));
  });
  return (
    <main className="entry">
      <h1>Sign up</h1>
      <form onSubmit={form.submit} noValidate>
        <p>
          <label>
            Name <input {...form.input('name')} autoComplete="name" />
          </label>
        </p>
        <p>
          <label>
            Email <input {...form.input('email')} type="email" autoComplete="email" />
          </label>
        </p>
        <p>
          <label>
            Password (at least 8 characters){' '}
            <input {...form.input('password')} type="password" autoComplete="new-password" />
          </label>
        </p>
        <button disabled={form.saving}>{form.saving ? 'Signing up…' : 'Sign up'}</button>
        <FormError message={form.error} />
      </form>
      <p>
        <button type="button" disabled={form.saving} onClick={() => session.set({ entry: 'login' })}>
          Log in instead
        </button>
      </p>
    </main>
  );
}
