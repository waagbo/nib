import { useState, type FormEvent } from 'react';
import styles from './AddForm.module.css';

/** One field and a button. The text stays when adding fails. */
export function AddForm(props: {
  label: string;
  button: string;
  maxLength: number;
  type?: 'text' | 'email';
  onAdd: (value: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!value.trim() || busy) return;
    setBusy(true);
    // Only what was sent is cleared: more may have been typed in the meantime.
    if (await props.onAdd(value)) setValue((now) => (now.startsWith(value) ? now.slice(value.length) : now));
    setBusy(false);
  };

  return (
    <form className={styles.form} onSubmit={submit}>
      <input
        type={props.type ?? 'text'}
        aria-label={props.label}
        placeholder={props.label}
        value={value}
        maxLength={props.maxLength}
        onChange={(event) => setValue(event.target.value)}
      />
      <button disabled={busy || !value.trim()}>{props.button}</button>
    </form>
  );
}
