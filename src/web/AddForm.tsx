import { type FormEvent, useState } from 'react'
import styles from './AddForm.module.css'

/** One field and a button. The text stays when adding fails, so it is not lost. */
export function AddForm(props: {
  label: string
  button: string
  /** Shown in the empty field, when the label is too long for it. */
  placeholder?: string
  maxLength: number
  onAdd: (text: string) => Promise<boolean>
}) {
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!text.trim() || busy) return
    setBusy(true)
    // Unless something new has been typed meanwhile.
    if (await props.onAdd(text)) setText((current) => (current === text ? '' : current))
    setBusy(false)
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <input
        aria-label={props.label}
        placeholder={props.placeholder ?? props.label}
        maxLength={props.maxLength}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <button type="submit">{props.button}</button>
    </form>
  )
}
