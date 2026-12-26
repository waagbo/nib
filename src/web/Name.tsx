import { type FormEvent, type ReactNode, useState } from 'react'
import styles from './AddForm.module.css'

/** A name that turns into a field. `children` gets the function that starts the editing. */
export function Name(props: {
  value: string
  label: string
  onSave: (name: string) => Promise<boolean>
  children: (edit: () => void) => ReactNode
}) {
  const [draft, setDraft] = useState<string>()
  if (draft === undefined) return props.children(() => setDraft(props.value))

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (draft === props.value || (await props.onSave(draft!))) setDraft(undefined)
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <input
        aria-label={props.label}
        maxLength={100}
        autoFocus
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && setDraft(undefined)}
      />
      <button type="submit">Save</button>
      <button type="button" onClick={() => setDraft(undefined)}>
        Cancel
      </button>
    </form>
  )
}
