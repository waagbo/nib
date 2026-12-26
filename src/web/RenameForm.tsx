import { useEffect, useRef, useState, type FormEvent } from 'react';
import { maxName } from '../shared/api';
import { message } from './api';
import styles from './RenameForm.module.css';

interface Props {
  label: string;
  name: string;
  onSave: (name: string) => Promise<void>;
  /** Called once the name is saved, or the form is given up. */
  onDone: () => void;
  /** Called with a typed name when the form is taken off the screen before that, as when what it names has gone. */
  onDiscarded: (typed: string) => void;
}

/** The name of a board or list, in the place of its heading, to be changed. */
export function RenameForm({ label, name, onSave, onDone, onDiscarded }: Props) {
  /** As it was when the form opened. */
  const [original] = useState(name);
  const [value, setValue] = useState(name);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  /** A save that failed may have reached the server all the same. */
  const [failed, setFailed] = useState(false);
  const typed = useRef(name);
  typed.current = value.trim();
  const done = useRef(false);

  useEffect(
    () => () => {
      if (!done.current && typed.current && typed.current !== original) onDiscarded(typed.current);
    },
    // Only when the form goes.
    [],
  );

  function finish() {
    done.current = true;
    onDone();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const next = value.trim();
    if (!next) return setError('A name can’t be blank.');
    // Counted in code points, as the server does.
    if ([...next].length > maxName) return setError(`A name can have at most ${maxName} characters.`);
    if (next === original && !failed) return finish();
    setBusy(true);
    setError('');
    try {
      await onSave(next);
      finish();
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
        onKeyDown={(e) => e.key === 'Escape' && !busy && finish()}
      />
      <button disabled={busy}>Save</button>
      <button type="button" disabled={busy} onClick={finish}>
        Cancel
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
