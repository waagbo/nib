import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError, messageOf, type User, whenLoginExpires } from './api'
import styles from './App.module.css'
import { AuthForm } from './AuthForm'
import { BoardPage } from './BoardPage'
import { Boards } from './Boards'
import { Modal } from './Modal'
import { leaving } from './unsaved'

export function App() {
  // undefined while we ask the server who this is.
  const [user, setUser] = useState<User | null>()
  const [path, setPath] = useState(location.pathname)
  const [notice, setNotice] = useState('')
  const [expired, setExpired] = useState(false)
  // Goes up when someone logs in again, and views read their data again.
  const [logins, setLogins] = useState(0)
  const shown = useRef(path)
  shown.current = path

  useEffect(() => {
    api<User>('GET', '/api/me').then(setUser, (error) => {
      if (!(error instanceof ApiError && error.status === 401)) setNotice(messageOf(error))
      setUser(null)
    })
    whenLoginExpires(() => setExpired(true))
    const back = () => {
      if (leaving()) setPath(location.pathname)
      // Stay: put the address of what is on screen back.
      else history.pushState(null, '', shown.current)
    }
    addEventListener('popstate', back)
    return () => removeEventListener('popstate', back)
  }, [])

  // `replace` is for leaving a page that is gone, so that Back does not return to it.
  const go = useCallback((to: string, message = '', replace = false) => {
    history[replace ? 'replaceState' : 'pushState'](null, '', to)
    setPath(to)
    setNotice(message)
  }, [])

  async function logOut() {
    try {
      await api('POST', '/api/logout')
      setUser(null)
      go('/')
    } catch (failure) {
      setNotice(messageOf(failure))
    }
  }

  if (user === undefined) return null
  if (user === null) {
    return (
      <AuthForm
        problem={notice}
        onDone={(someone) => {
          setNotice('')
          setUser(someone)
        }}
      />
    )
  }

  const boardId = /^\/boards\/(\d+)$/.exec(path)?.[1]
  return (
    <div className={styles.app}>
      <header className={styles.header}>
        <a
          href="/"
          className={styles.home}
          onClick={(event) => {
            event.preventDefault()
            go('/')
          }}
        >
          Taskboard
        </a>
        <span className={styles.who}>{user.name}</span>
        <button type="button" onClick={logOut}>
          Log out
        </button>
      </header>
      {notice && (
        <p role="alert" className={styles.notice}>
          {notice}
        </p>
      )}
      {boardId ? (
        <BoardPage key={boardId} id={Number(boardId)} user={user} go={go} logins={logins} />
      ) : (
        <Boards go={go} logins={logins} />
      )}
      {expired && (
        <Modal label="Log in again">
          <AuthForm
            email={user.email}
            onDone={() => {
              setExpired(false)
              setLogins((n) => n + 1)
            }}
          />
        </Modal>
      )}
    </div>
  )
}
