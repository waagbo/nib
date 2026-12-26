import { useEffect, useState } from 'react'
import { api } from './api'

/** What a GET answers: `data` once it has arrived, or `failure` if it did not. */
export function useLoad<T>(path: string) {
  const [data, setData] = useState<T>()
  const [failure, setFailure] = useState<unknown>()

  useEffect(() => {
    let wanted = true
    api<T>('GET', path).then(
      (answer) => wanted && setData(answer),
      (error: unknown) => wanted && setFailure(error),
    )
    return () => {
      wanted = false
    }
  }, [path])

  return { data, setData, failure }
}
