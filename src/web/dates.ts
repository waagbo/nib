import { useEffect, useState } from 'react'

/** "2027-03-01" as this person writes dates. A due date is a day, so it is read in their own calendar. */
export function formatDate(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  const local = new Date(2000, 0, 1)
  local.setFullYear(year, month - 1, day)
  return local.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** The day it is for this person, as "2027-03-01". It changes while a page is left open. */
export function useToday() {
  const [today, setToday] = useState(localDay)
  useEffect(() => {
    const look = () => setToday(localDay())
    const timer = setInterval(look, 60_000)
    // Timers sleep in a hidden tab.
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])
  return today
}

function localDay() {
  const now = new Date()
  const two = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}
