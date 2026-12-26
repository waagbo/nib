import { useRef, useState, type ReactNode } from 'react';
import { ConfirmDialog } from './ConfirmDialog.js';
import styles from './NameBar.module.css';
import { RenameForm } from './RenameForm.js';

interface Props {
  /** The name as shown, which the controls stand beside. */
  children: ReactNode;
  name: string;
  /** The label of the field the new name is typed in. */
  field: string;
  /** What the buttons say they act on, such as "board" or "list Doing". */
  subject: string;
  /** What deleting will lose. */
  warning: string;
  onRename: (name: string) => Promise<boolean>;
  onDelete: () => Promise<unknown>;
}

/** The name of a board or a list, with the controls to rename and delete it. */
export function NameBar({ children, name, field, subject, warning, onRename, onDelete }: Props) {
  const bar = useRef<HTMLDivElement>(null);
  const [renaming, setRenaming] = useState(false);
  // Whether focus belongs on the button that opened the form.
  const [renamed, setRenamed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function confirmed() {
    setConfirming(false);
    setDeleting(true);
    await onDelete();
    setDeleting(false);
  }

  if (renaming) {
    return (
      <div ref={bar} className={styles.bar}>
        <RenameForm
          label={field}
          name={name}
          onRename={onRename}
          onClose={() => {
            // Not if they have gone on to something else while it was being saved.
            const focused = document.activeElement;
            setRenamed(focused === document.body || bar.current!.contains(focused));
            setRenaming(false);
          }}
        />
      </div>
    );
  }

  return (
    <div ref={bar} className={styles.bar}>
      {children}
      <button autoFocus={renamed} className={styles.rename} aria-label={`Rename ${subject}`} onClick={() => setRenaming(true)}>
        Rename
      </button>
      {/* Not `disabled`, which would drop the focus that returns here. */}
      <button
        className={styles.delete}
        aria-label={`Delete ${subject}`}
        aria-disabled={deleting}
        onClick={() => !deleting && setConfirming(true)}
      >
        Delete
      </button>
      {confirming && (
        <ConfirmDialog
          heading={`Delete ${subject}?`}
          text={warning}
          onConfirm={confirmed}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}
