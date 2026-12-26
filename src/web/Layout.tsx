import { useState } from 'react'
import { Link, Outlet } from 'react-router'
import type { User } from '../shared/api'
import { messageFor } from './api'
import { useAuth } from './auth'

/** The frame around every screen that needs a login. */
export function Layout({ user }: { user: User }) {
  const { logOut } = useAuth()
  const [error, setError] = useState<string>()

  return (
    <>
      <header>
        <Link to="/" className="brand">
          Taskboard
        </Link>
        <span className="who">{user.name}</span>
        <button type="button" onClick={() => logOut().catch((failure) => setError(messageFor(failure)))}>
          Log out
        </button>
      </header>
      <main>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <Outlet />
      </main>
    </>
  )
}
