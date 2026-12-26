import { useState, type FormEvent } from 'react';

/** A field and a button that send one new name, title or email. */
export function NewItem(props: {
  label: string;
  button: string;
  maxLength: number;
  /** The keyboard that a phone shows. */
  inputMode?: 'email';
  onAdd: (value: string) => Promise<unknown>;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!value.trim() || busy) return;
    setBusy(true);
    try {
      await props.onAdd(value);
      setValue('');
    } catch {
      // The screen shows the error, and the text stays in the field.
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="new-item" onSubmit={submit}>
      <input aria-label={props.label} placeholder={props.label} maxLength={props.maxLength} inputMode={props.inputMode}
        value={value} onChange={(e) => setValue(e.target.value)} />
      <button type="submit">{props.button}</button>
    </form>
  );
}
