import { useRef, useState, type FormEvent } from 'react';
import { message } from './api';

/** One text field and its button. What was typed stays until it has been saved. */
export function InlineForm(props: { label: string; button: string; type?: string; onSubmit: (value: string) => Promise<unknown> }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const latest = useRef(value);
  latest.current = value;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    const sent = value;
    setBusy(true);
    setError('');
    try {
      await props.onSubmit(sent);
      // Text typed while saving is the next entry: leave it.
      if (latest.current === sent) setValue('');
    } catch (failure) {
      setError(message(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="inline" onSubmit={submit} noValidate>
      <input aria-label={props.label} placeholder={props.label} type={props.type ?? 'text'} value={value} onChange={(e) => setValue(e.target.value)} />
      <button disabled={busy}>{props.button}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
