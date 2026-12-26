import { useState, type FormEvent } from 'react';
import { MAX_LENGTH } from '../shared/limits.js';
import styles from './RenameForm.module.css';

interface Props {
  label: string;
  name: string;
  /** Resolves to whether the new name was saved. */
  onRename: (name: string) => Promise<boolean>;
  onClose: () => void;
}

/** The name of a board or a list, being changed where it stands. */
export function RenameForm({ label, name, onRename, onClose }: Props) {
  // The name when opened. Only a change from it is saved.
  const [opened] = useState(name);
  const [text, setText] = useState(name);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !text.trim()) return;
    if (text === opened) return onClose();
    setBusy(true);
    if (await onRename(text)) return onClose();
    setBusy(false);
  }

  return (
    <form
      className={styles.form}
      onSubmit={submit}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !busy) onClose();
      }}
    >
      <input
        autoFocus
        onFocus={(event) => event.target.select()}
        aria-label={label}
        value={text}
        maxLength={MAX_LENGTH.name}
        readOnly={busy}
        onChange={(event) => setText(event.target.value)}
      />
      <button disabled={busy || !text.trim()}>Save</button>
      <button type="button" className={styles.cancel} disabled={busy} onClick={onClose}>
        Cancel
      </button>
    </form>
  );
}
