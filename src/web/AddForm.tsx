import { useState, type FormEvent } from 'react';
import { message } from './api';
import styles from './AddForm.module.css';

interface Props {
  label: string;
  button: string;
  onAdd: (value: string) => Promise<void>;
  /** Which keyboard a phone shows. */
  inputMode?: 'email';
}

/** One field and a button, for adding a board, list or card, or for an invite. Stays ready for the next one. */
export function AddForm({ label, button, onAdd, inputMode }: Props) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!value.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      await onAdd(value);
      setValue('');
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <input
        aria-label={label}
        placeholder={label}
        inputMode={inputMode}
        autoCapitalize={inputMode === 'email' ? 'none' : undefined}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button>{button}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
