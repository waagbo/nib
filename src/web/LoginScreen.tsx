import { useState, type FormEvent } from 'react'
import { LIMITS } from '../shared/api'
import { messageFor } from './api'
import { useAuth } from './auth'

export function LoginScreen({ notice }: { notice?: string }) {
  const { logIn, signUp } = useAuth()
  const [signingUp, setSigningUp] = useState(false)
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  function choose(next: boolean) {
    setSigningUp(next)
    setError(undefined)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const field = (name: string) => String(form.get(name) ?? '')
    setBusy(true)
    setError(undefined)
    try {
      if (signingUp) await signUp(field('name'), field('email'), field('password'))
      else await logIn(field('email'), field('password'))
    } catch (failure) {
      setError(messageFor(failure))
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <h1>Taskboard</h1>
      {notice && <p className="notice">{notice}</p>}
      <div className="card">
        <div className="tabs">
          <button type="button" aria-pressed={!signingUp} onClick={() => choose(false)}>
            Log in
          </button>
          <button type="button" aria-pressed={signingUp} onClick={() => choose(true)}>
            Sign up
          </button>
        </div>
        {/* The server checks the fields, so that every error reads the same way. */}
        <form onSubmit={submit} noValidate>
          {signingUp && (
            <label>
              Name
              <input name="name" autoComplete="name" />
            </label>
          )}
          <label>
            Email
            <input name="email" type="email" autoComplete="email" />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete={signingUp ? 'new-password' : 'current-password'} />
          </label>
          {signingUp && <p className="hint">At least {LIMITS.passwordMin} characters.</p>}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy}>
            {signingUp ? 'Sign up' : 'Log in'}
          </button>
        </form>
      </div>
    </main>
  )
}
