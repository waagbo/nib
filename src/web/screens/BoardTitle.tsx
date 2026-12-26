import { useState } from 'react';
import { RenameForm } from '../RenameForm';
import styles from './BoardScreen.module.css';

interface Props {
  name: string;
  /** Only the owner renames and deletes the board. */
  owns: boolean;
  onRename: (name: string) => Promise<void>;
  onDelete: () => Promise<void>;
  onNameDiscarded: (typed: string) => void;
  /** The button for this shows on a phone only, where the screen is small. */
  menuOpen: boolean;
  onToggleMenu: () => void;
}

export function BoardTitle({ name, owns, onRename, onDelete, onNameDiscarded, menuOpen, onToggleMenu }: Props) {
  const [renaming, setRenaming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!window.confirm(`Delete the board “${name}” with all its lists and cards, for every member? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await onDelete();
    } catch {
      // The board says what went wrong.
      setBusy(false);
    }
  }

  return (
    <div className={styles.title}>
      {renaming ? (
        <RenameForm
          label="Board name"
          name={name}
          onSave={onRename}
          onDone={() => setRenaming(false)}
          onDiscarded={onNameDiscarded}
        />
      ) : (
        <div className={styles.titleBar}>
          <h1 className={styles.name}>{name}</h1>
          <button className={styles.menuToggle} aria-label="Board menu" aria-expanded={menuOpen} onClick={onToggleMenu}>
            ☰
          </button>
          {owns && (
            <div className={`${styles.boardActions} ${styles.inMenu}`}>
              <button disabled={busy} onClick={() => setRenaming(true)}>
                Rename board
              </button>
              <button disabled={busy} className={styles.delete} onClick={remove}>
                Delete board
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
