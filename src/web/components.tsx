import { useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { messageOf } from './api.js';
import { navigate } from './navigation.js';

export const Loading = () => <p role="status">Loading…</p>;

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="error">
      <span>{message}</span>
      <button type="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}

export function Link({ to, children }: { to: string; children: ReactNode }) {
  const follow = (event: MouseEvent) => {
    // Leave opening in a new tab to the browser.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to);
  };
  return (
    <a href={to} onClick={follow}>
      {children}
    </a>
  );
}

/** One field that creates something. The typed text stays until the server has taken it. */
export function AddForm(props: {
  label: string;
  button: string;
  type?: 'email';
  onAdd: (value: string) => Promise<void>;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !value.trim()) return;
    setBusy(true);
    setError(undefined);
    try {
      await props.onAdd(value);
      setValue('');
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="add" onSubmit={submit}>
      <input
        type={props.type}
        aria-label={props.label}
        placeholder={props.label}
        value={value}
        readOnly={busy}
        onChange={(event) => setValue(event.target.value)}
      />
      <button disabled={busy}>{props.button}</button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </form>
  );
}
