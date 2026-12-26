import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { User } from '../shared/api'
import { api, messageFor, RequestError, whenLoginEnds } from './api'

type State =
  | { status: 'checking' }
  | { status: 'unreachable'; message: string }
  | { status: 'loggedOut'; notice?: string }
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
          error instanceof RequestError && error.status === 401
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
        // 401: the login had already ended, which is what was asked for.
        if (!(error instanceof RequestError && error.status === 401)) throw error
      }
      setState({ status: 'loggedOut' })
    },
  }

  return <AuthContext value={auth}>{children}</AuthContext>
}
