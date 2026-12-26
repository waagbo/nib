import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import styles from './NameBar.module.css';

interface Props {
  what: 'board' | 'list';
  name: string;
  /** What deleting takes with it, asked before it is done. */
  question: string;
  rename: (name: string) => Promise<void>;
  remove: () => Promise<void>;
  /** The heading that shows the name. */
  children: ReactNode;
}

/** A heading with the ways to rename and delete what it names. */
export function NameBar({ what, name, question, rename, remove, children }: Props) {
  // The name as it was when editing began; undefined when not editing.
  const [before, setBefore] = useState<string>();
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  // A save that failed may still have reached the server, so the name then may be either.
  const unsure = useRef(false);
  const editing = before !== undefined;

  useEffect(() => {
    if (wasEditing.current && !editing) opener.current?.focus({ preventScroll: true });
    wasEditing.current = editing;
  }, [editing]);

  function close() {
    setBefore(undefined);
    setError('');
  }

  async function attempt(act: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await act();
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    // Only a changed name is sent, so that someone else's new name is not undone.
    if ((!unsure.current && value.trim() === before) || (await attempt(() => rename(value)))) close();
    else unsure.current = true;
  }

  const alert = error && (
    <p role="alert" className={styles.error}>
      {error}
    </p>
  );

  if (editing) {
    return (
      <form onSubmit={submit} className={styles.bar}>
        <input
          aria-label={`Name of the ${what}`}
          value={value}
          required
          readOnly={busy}
          autoFocus
          onFocus={(event) => event.target.select()}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => event.key === 'Escape' && !busy && close()}
        />
        <button disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        <button type="button" disabled={busy} onClick={close}>
          Cancel
        </button>
        {alert}
      </form>
    );
  }

  return (
    <div className={styles.bar}>
      {children}
      <button
        ref={opener}
        type="button"
        className={styles.action}
        aria-label={`Rename ${what}`}
        disabled={busy}
        onClick={() => {
          unsure.current = false;
          setBefore(name);
          setValue(name);
          setError('');
        }}
      >
        Rename
      </button>
      <button
        type="button"
        className={styles.action}
        aria-label={`Delete ${what}`}
        disabled={busy}
        onClick={() => window.confirm(question) && void attempt(remove)}
      >
        {busy ? 'Deleting…' : 'Delete'}
      </button>
      {alert}
    </div>
  );
}
