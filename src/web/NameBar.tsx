import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { showError } from './api.ts';

export interface Action {
  text: string;
  /** The full name of the button, for a screen reader. */
  label: string;
  disabled?: boolean;
  danger?: boolean;
  /** An arrow that moves the List. The keyboard focus stays on the arrows after it. */
  arrow?: boolean;
  run: () => Promise<void>;
}

/** The name of a Board or a List, with the controls that change it. An error shows below them. */
export function NameBar(props: {
  heading: 'h1' | 'h2';
  name: string;
  /** Without this, there are no controls. */
  controls?: {
    kind: 'board' | 'list';
    /** Tells the buttons of one List from those of a different one. */
    listName?: string;
    onRename: (name: string) => Promise<void>;
    actions: Action[];
  };
  onError: (error: unknown) => void;
}) {
  const { heading: Heading, name, controls } = props;
  // The name at the time when the User started to edit it, and the text in the field.
  const [edit, setEdit] = useState<{ before: string; text: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const renameButton = useRef<HTMLButtonElement>(null);
  const edited = useRef(false);
  const pressed = useRef<HTMLButtonElement>(null);

  // After the field closes, the focus goes back to the button that opened it.
  useEffect(() => {
    if (!edit && edited.current) renameButton.current?.focus();
    edited.current = edit !== undefined;
  }, [edit]);

  // A button loses the focus when it is disabled, or when its List moves. It gets the focus back.
  // At an end of the Board the arrow stays disabled, so the other arrow gets it.
  useEffect(() => {
    const button = pressed.current;
    if (busy || !button) return;
    pressed.current = null;
    if (document.activeElement !== document.body && document.activeElement !== button) return;
    const target = button.disabled ? button.parentElement!.querySelector<HTMLButtonElement>('[data-arrow]:enabled') : button;
    target?.focus();
  }, [busy]);

  async function change(run: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await run();
      setEdit(undefined);
    } catch (e) {
      showError(e, props.onError, setError);
    } finally {
      setBusy(false);
    }
  }

  function cancel() {
    if (busy) return;
    setError('');
    setEdit(undefined);
  }

  function save(event: FormEvent) {
    event.preventDefault();
    if (!edit!.text.trim()) return setError('The name cannot be blank.');
    if (edit!.text === edit!.before) return cancel();
    void change(() => controls!.onRename(edit!.text));
  }

  const kind = controls?.kind;
  const suffix = controls?.listName ? `${kind} ${controls.listName}` : kind;
  return (
    <div className="name-bar">
      {controls && edit ? (
        <form onSubmit={save} onKeyDown={(e: KeyboardEvent) => { if (e.key === 'Escape') cancel(); }}>
          <input autoFocus aria-label={kind === 'board' ? 'Board name' : 'List name'} maxLength={100} value={edit.text}
            onChange={(e) => setEdit({ ...edit, text: e.target.value })} />
          <button type="submit" disabled={busy}>Save</button>
          <button type="button" className="link" disabled={busy} onClick={cancel}>Cancel</button>
        </form>
      ) : (
        <>
          <Heading>{name}</Heading>
          {controls && (
            <div className="name-actions">
              <button ref={renameButton} type="button" className="link" aria-label={`Rename ${suffix}`} disabled={busy}
                onClick={() => { setError(''); setEdit({ before: name, text: name }); }}>Rename</button>
              {controls.actions.map((action) => (
                <button key={action.label} type="button" className={action.danger ? 'link danger' : 'link'}
                  aria-label={action.label} title={action.label} disabled={busy || action.disabled}
                  data-arrow={action.arrow || undefined}
                  onClick={(event) => {
                    if (action.arrow) pressed.current = event.currentTarget;
                    void change(action.run);
                  }}>{action.text}</button>
              ))}
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
