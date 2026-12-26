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
    if (await props.onAdd(value)) setValue('');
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
