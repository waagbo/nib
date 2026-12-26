import { type FormEvent, useState } from 'react'
import { api, messageOf, type User } from './api'
import styles from './AuthForm.module.css'

type Props = {
  onDone: (user: User) => void
  /** Set when a login ran out: the same person logs in again. */
  email?: string
  /** What went wrong before the form was shown. */
  problem?: string
}

export function AuthForm({ onDone, email, problem = '' }: Props) {
  const [signingUp, setSigningUp] = useState(false)
  const [error, setError] = useState(problem)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      onDone(await api<User>('POST', signingUp ? '/api/signup' : '/api/login', fields))
    } catch (failure) {
      setError(messageOf(failure))
    } finally {
      setBusy(false)
    }
  }

  const form = (
    <form className={styles.form} onSubmit={submit}>
        <h1>{email ? 'Log in again' : signingUp ? 'Sign up' : 'Log in'}</h1>
        {email && <p>Your login has expired. What you were doing is still here.</p>}
        {signingUp && (
          <label>
            Name
            <input name="name" autoComplete="name" required />
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" defaultValue={email} readOnly={!!email} required />
        </label>
        <label>
          Password
          <input
            name="password"
            type="password"
            autoComplete={signingUp ? 'new-password' : 'current-password'}
            minLength={signingUp ? 8 : undefined}
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy}>
          {signingUp ? 'Sign up' : 'Log in'}
        </button>
        {!email && (
          <button
            type="button"
            className="link"
            onClick={() => {
              setSigningUp(!signingUp)
              setError('')
            }}
          >
            {signingUp ? 'Have an account? Log in' : 'New here? Sign up'}
          </button>
        )}
    </form>
  )
  return email ? form : <main className={styles.page}>{form}</main>
}
