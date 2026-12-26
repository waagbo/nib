import { useState, type FormEvent } from 'react';
import { messageOf } from './api';

/** One text field and a button, to make a board, a list or a card. */
export function AddForm(props: { label: string; button: string; onAdd: (value: string) => Promise<unknown> }) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await props.onAdd(value);
      setValue('');
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit}>
      <label>
        {props.label} <input value={value} onChange={(e) => setValue(e.target.value)} required />
      </label>{' '}
      <button disabled={busy}>{props.button}</button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
