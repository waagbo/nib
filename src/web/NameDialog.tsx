/** Renames a board or a list, in a dialog on top of the board. */
import { useState, type FormEvent } from 'react';
import { LoadError } from './components.js';
import { useModalDialog } from './dialog.js';

interface Props {
  thing: 'board' | 'list';
  /** The name when the dialog was opened. */
  initialName: string;
  /** The name as the board has it now, or undefined when the thing has been deleted. */
  name: string | undefined;
  /** Why the board could not be loaded again, if it could not. */
  loadError: string | undefined;
  onReload: () => void;
  onSave: (name: string) => Promise<void>;
  describeFailure: (error: unknown) => string;
  /** The save failed after the dialog was closed. */
  onFailedElsewhere: (error: unknown, name: string) => void;
  onClose: () => void;
}

export function NameDialog(props: Props) {
  const { thing } = props;
  const [last, setLast] = useState(props.initialName);
  if (props.name !== undefined && props.name !== last) setLast(props.name);
  const current = props.name ?? last;
  const gone = props.name === undefined;

  // Undefined until the user types something else, so that the field follows the board.
  const [draft, setDraft] = useState<string>();
  if (draft === current) setDraft(undefined);
  // The server trims names, so spaces around the name are no change.
  const dirty = draft !== undefined && draft.trim() !== current;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const { open, close, dialogProps } = useModalDialog({
    thing,
    busy: busy ? 'renamed' : undefined,
    dirty,
    onClose: props.onClose,
  });

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!dirty || busy || gone) return;
    setBusy(true);
    setError(undefined);
    try {
      await props.onSave(draft);
      // Not when the user has closed the dialog: another one may be open by now.
      if (open.current) props.onClose();
    } catch (caught) {
      if (!open.current) return props.onFailedElsewhere(caught, current);
      setError(props.describeFailure(caught));
      setBusy(false);
    }
  }

  return (
    <dialog {...dialogProps} className="popup" aria-labelledby="name-heading">
      <h2 id="name-heading">Rename {thing}</h2>
      {/* The one on the board is out of reach while the dialog is open. */}
      {props.loadError && <LoadError message={props.loadError} onRetry={props.onReload} />}
      <form onSubmit={save}>
        <div className="field">
          <label htmlFor="name">Name</label>
          <input id="name" value={draft ?? current} readOnly={busy} onChange={(event) => setDraft(event.target.value)} />
        </div>
        {gone ? (
          <p role="alert" className="error">
            This {thing} has been deleted.
          </p>
        ) : (
          error && (
            <p role="alert" className="error">
              {error}
            </p>
          )
        )}
        <div className="actions">
          <button disabled={!dirty || busy || gone}>{busy ? 'Saving…' : 'Save'}</button>
          <button type="button" onClick={close}>
            Close
          </button>
        </div>
      </form>
    </dialog>
  );
}
