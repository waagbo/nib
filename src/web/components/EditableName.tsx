import { useRef, useState } from 'react';
import { LIMITS } from '../../shared/types';
import styles from './EditableName.module.css';

/** A name that turns into a field when clicked. Enter saves, Escape keeps the old one. */
export function EditableName(props: { name: string; label: string; onSave: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);

  if (draft === null) {
    return (
      <button
        type="button"
        className={styles.name}
        aria-label={`${props.label}: ${props.name}`}
        title="Rename"
        onClick={() => {
          cancelled.current = false;
          setDraft(props.name);
        }}
      >
        {props.name}
      </button>
    );
  }

  const finish = () => {
    const name = draft.trim();
    setDraft(null);
    if (!cancelled.current && name && name !== props.name) props.onSave(name);
  };

  return (
    <input
      className={styles.input}
      aria-label={props.label}
      autoFocus
      value={draft}
      maxLength={LIMITS.name}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={finish}
      onKeyDown={(event) => {
        if (event.key === 'Escape') cancelled.current = true;
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
      }}
    />
  );
}
