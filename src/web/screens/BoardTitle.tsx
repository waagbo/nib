import { useState } from 'react';
import { message } from '../api';
import { RenameForm } from '../RenameForm';
import styles from './BoardScreen.module.css';

interface Props {
  name: string;
  /** Only the owner renames and deletes the board. */
  owns: boolean;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
}

export function BoardTitle({ name, owns, onRename, onDelete }: Props) {
  const [renaming, setRenaming] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!window.confirm(`Delete the board “${name}” with all its lists and cards, for every member? This cannot be undone.`)) return;
    setBusy(true);
    setError('');
    try {
      await onDelete();
    } catch (failure) {
      setError(`The board was not deleted: ${message(failure)}`);
      setBusy(false);
    }
  }

  return (
    <div className={styles.title}>
      {renaming ? (
        <RenameForm label="Board name" name={name} onSave={onRename} onDone={() => setRenaming(false)} />
      ) : (
        <div className={styles.titleBar}>
          <h1 className={styles.name}>{name}</h1>
          {owns && (
            <>
              <button disabled={busy} onClick={() => setRenaming(true)}>
                Rename board
              </button>
              <button disabled={busy} className={styles.delete} onClick={remove}>
                Delete board
              </button>
            </>
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
