import { type FormEvent, useState } from 'react';
import type { ApiError } from './api.ts';
import styles from './ui.module.css';

export const Loading = () => (
  <p role="status" className={styles.note}>
    Loading…
  </p>
);

export function Failure({ error, retry }: { error: ApiError; retry: () => void }) {
  return (
    <div role="alert" className={styles.failure}>
      <span>{error.message}</span>
      <button type="button" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

interface AddFormProps {
  label: string;
  button: string;
  add: (value: string) => Promise<void>;
  /** An email is typed. Not type="email", which refuses some addresses that the server takes. */
  email?: boolean;
}

/**
 * One field that adds something. What was typed stays until it is saved.
 * No maxLength: it counts otherwise than the server does, and cuts a paste without a word.
 */
export function AddForm({ label, button, add, email }: AddFormProps) {
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      await add(value);
      setValue('');
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className={styles.add}>
      <input
        aria-label={label}
        placeholder={label}
        value={value}
        inputMode={email ? 'email' : undefined}
        autoCapitalize={email ? 'none' : undefined}
        required
        readOnly={saving}
        onChange={(event) => setValue(event.target.value)}
      />
      <button disabled={saving}>{saving ? 'Saving…' : button}</button>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </form>
  );
}
