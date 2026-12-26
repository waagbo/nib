import { useState, type FormEvent } from 'react';
import styles from './AddForm.module.css';

/** One text field and a button. The text stays if adding it fails. */
export function AddForm({ label, button, onAdd }: { label: string; button: string; onAdd: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    setBusy(true);
    if (await onAdd(text)) setText('');
    setBusy(false);
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <input
        className={styles.input}
        aria-label={label}
        placeholder={label}
        value={text}
        readOnly={busy}
        onChange={(event) => setText(event.target.value)}
      />
      <button className={styles.button} disabled={busy || !text.trim()}>
        {button}
      </button>
    </form>
  );
}
