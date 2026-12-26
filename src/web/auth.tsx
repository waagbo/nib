import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { User } from '../shared/api'
import { api, isNotLoggedIn, messageFor, whenLoginEnds } from './api'

type State =
  | { status: 'checking' }
  | { status: 'unreachable'; message: string }
  // byChoice: they logged out, so where they were is not theirs to return to.
  | { status: 'loggedOut'; notice?: string; byChoice?: boolean }
  | { status: 'loggedIn'; user: User }

interface Auth {
  state: State
  signUp(name: string, email: string, password: string): Promise<void>
  logIn(email: string, password: string): Promise<void>
  logOut(): Promise<void>
}

const AuthContext = createContext<Auth | null>(null)

export function useAuth() {
  return useContext(AuthContext)!
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'checking' })

  useEffect(() => {
    // Someone who was never logged in here has no login that could have ended.
    whenLoginEnds(() =>
      setState((current) =>
        current.status === 'loggedIn'
          ? { status: 'loggedOut', notice: 'Your login has ended. Please log in again.' }
          : current,
      ),
    )
    api<User>('GET', '/me').then(
      (user) => setState({ status: 'loggedIn', user }),
      (error: unknown) =>
        setState(
          isNotLoggedIn(error)
            ? { status: 'loggedOut' }
            : { status: 'unreachable', message: messageFor(error) },
        ),
    )
  }, [])

  const auth: Auth = {
    state,
    async signUp(name, email, password) {
      const user = await api<User>('POST', '/signup', { name, email, password })
      setState({ status: 'loggedIn', user })
    },
    async logIn(email, password) {
      const user = await api<User>('POST', '/login', { email, password })
      setState({ status: 'loggedIn', user })
    },
    async logOut() {
      try {
        await api('POST', '/logout')
      } catch (error) {
        // The login had already ended, and the listener above has said so.
        if (isNotLoggedIn(error)) return
        throw error
      }
      setState({ status: 'loggedOut', byChoice: true })
    },
  }

  return <AuthContext value={auth}>{children}</AuthContext>
}
