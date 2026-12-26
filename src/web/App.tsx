import { Navigate, Route, Routes, useLocation } from 'react-router'
import { useAuth } from './auth'
import { BoardScreen } from './BoardScreen'
import { Layout } from './Layout'
import { LoginScreen } from './LoginScreen'
import { MyBoards } from './MyBoards'

export function App() {
  const { state } = useAuth()
  const location = useLocation()

  if (state.status === 'checking') return <p className="status">Loading…</p>
  if (state.status === 'unreachable') {
    return (
      <p className="status" role="alert">
        {state.message} <button onClick={() => window.location.reload()}>Retry</button>
      </p>
    )
  }

  if (state.status === 'loggedOut') {
    // Remember where they were heading, to go there once logged in.
    const returnTo = state.byChoice ? undefined : { from: location.pathname }
    return (
      <Routes>
        <Route path="/login" element={<LoginScreen notice={state.notice} />} />
        <Route path="*" element={<Navigate to="/login" replace state={returnTo} />} />
      </Routes>
    )
  }

  const from = (location.state as { from?: string } | null)?.from
  return (
    <Routes>
      <Route path="/login" element={<Navigate to={from ?? '/'} replace />} />
      <Route element={<Layout user={state.user} />}>
        <Route path="/" element={<MyBoards />} />
        <Route path="/boards/:id" element={<BoardScreen user={state.user} />} />
        <Route path="*" element={<h1>Page not found</h1>} />
      </Route>
    </Routes>
  )
}
