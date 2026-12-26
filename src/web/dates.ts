import { useEffect, useState } from 'react'

/** Today where the viewer is, in the form a due date has, such as `2027-03-01`. */
function today() {
  const now = new Date()
  const two = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}

/** `today()`, drawing the screen again if it is still open when the day changes. */
export function useToday() {
  const [, setDay] = useState(today)
  useEffect(() => {
    const timer = setInterval(() => setDay(today()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return today()
}

/** A due date as shown on screen. Read and written in local time, so that the day cannot shift. */
export const formatDate = (date: string) =>
  new Date(`${date}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
