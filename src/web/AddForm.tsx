import { useState, type FormEvent } from 'react';
import styles from './AddForm.module.css';
import { messageOf } from './api';

/** One text field and a button, to make a board, a list or a card, or to invite a user. */
export function AddForm(props: {
  label: string;
  button: string;
  type?: 'text' | 'email';
  onAdd: (value: string) => Promise<unknown>;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await props.onAdd(value);
      setValue('');
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <label>
        {props.label} <input type={props.type} value={value} onChange={(e) => setValue(e.target.value)} required />
      </label>
      <button disabled={busy}>{props.button}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
