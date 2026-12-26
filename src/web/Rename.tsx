import { useState, type FormEvent } from 'react';
import { messageOf } from './api';

interface RenameProps {
  /** The name at this time. */
  name: string;
  /** What the button says, and its name for a screen reader, such as "Rename list Done". */
  button: string;
  label: string;
  /** The name of the text field. */
  field: string;
  /** Saves the new name, and shows it. */
  onRename: (name: string) => Promise<unknown>;
}

/** A button that opens a form for a new name of a board or a list. */
export function Rename({ name, button, label, field, onRename }: RenameProps) {
  /** The name as it was when the form opened, and the text in the field. */
  const [draft, setDraft] = useState<{ before: string; text: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const close = () => {
    setDraft(undefined);
    setError('');
  };

  if (!draft) {
    return (
      <button type="button" aria-label={label} onClick={() => setDraft({ before: name, text: name })}>
        {button}
      </button>
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    // An unchanged name must not undo the work of a different member.
    if (draft!.text === draft!.before) return close();
    setBusy(true);
    setError('');
    try {
      await onRename(draft!.text);
      close();
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit}>
      <label>
        {field}{' '}
        <input value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} required autoFocus />
      </label>{' '}
      <button disabled={busy}>Save</button>{' '}
      <button type="button" disabled={busy} onClick={close}>
        Cancel
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
