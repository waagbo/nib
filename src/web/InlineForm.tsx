import { useRef, useState, type FormEvent } from 'react';
import { message } from './api';
import { useMounted } from './useMounted';
import { useUnsaved } from './unsaved';

type Props = {
  label: string;
  button: string;
  onSubmit: (value: string) => Promise<unknown>;
  type?: string;
  initial?: string;
  /** Groups the unsaved text, so it can be found again when its place on the screen goes. */
  scope?: string;
  onCancel?: () => void;
};

/** One text field and its button. What was typed stays until it has been saved. */
export function InlineForm({ label, button, onSubmit, type = 'text', initial = '', scope, onCancel }: Props) {
  // Until the user types, the field follows its initial value, which others can change.
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? initial;
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const latest = useRef(typed);
  latest.current = typed;
  const dirty = value !== initial;
  useUnsaved(dirty ? value : null, scope);
  const mounted = useMounted();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const sent = typed;
    setBusy(true);
    setError('');
    try {
      await onSubmit(value);
      // Text typed while saving is the next entry: leave it.
      if (mounted.current && latest.current === sent) {
        setTyped(null);
        onCancel?.();
      }
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  const cancel = () => (!dirty || window.confirm('Discard what you typed?')) && onCancel!();

  return (
    <form className="inline" onSubmit={submit} noValidate>
      <input
        aria-label={label}
        placeholder={label}
        type={type}
        value={value}
        autoFocus={onCancel !== undefined}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && onCancel && cancel()}
      />
      <button disabled={busy}>{button}</button>
      {onCancel && (
        <button type="button" className="quiet" onClick={cancel}>
          Cancel
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
