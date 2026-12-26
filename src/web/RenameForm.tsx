import { useState, type FormEvent } from 'react';
import { maxName } from '../shared/api';
import { message } from './api';
import styles from './RenameForm.module.css';

interface Props {
  label: string;
  name: string;
  onSave: (name: string) => Promise<void>;
  /** Called once the name is saved, or the form is given up. */
  onDone: () => void;
}

/** The name of a board or list, in the place of its heading, to be changed. */
export function RenameForm({ label, name, onSave, onDone }: Props) {
  /** As it was when the form opened. */
  const [original] = useState(name);
  const [value, setValue] = useState(name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** A save that failed may have reached the server all the same. */
  const [failed, setFailed] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const next = value.trim();
    if (!next) return setError('A name can’t be blank.');
    // Counted in code points, as the server does.
    if ([...next].length > maxName) return setError(`A name can have at most ${maxName} characters.`);
    if (next === original && !failed) return onDone();
    setBusy(true);
    setError('');
    try {
      await onSave(next);
      onDone();
    } catch (failure) {
      setError(`Not renamed: ${message(failure)}`);
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit}>
      <input
        aria-label={label}
        value={value}
        readOnly={busy}
        autoFocus
        onFocus={(e) => e.target.select()}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && !busy && onDone()}
      />
      <button disabled={busy}>Save</button>
      <button type="button" disabled={busy} onClick={onDone}>
        Cancel
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
