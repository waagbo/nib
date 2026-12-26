import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { User } from '../../shared/types';

export function Avatar({ user }: { user: User }) {
  const words = user.name.split(/\s+/);
  const initials = [words[0], words.length > 1 ? words.at(-1) : undefined]
    .map((word) => (word ? [...word][0] : ''))
    .join('')
    .toUpperCase();
  return (
    <span
      className="avatar"
      style={{ background: `hsl(${(user.id * 137) % 360} 45% 38%)` }}
      title={`${user.name} (${user.email})`}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="modal"
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // Only a press that also started on the backdrop closes, not a text selection that ends there.
      onMouseDown={(event) => (pressedOutside.current = event.target === ref.current)}
      onClick={(event) => pressedOutside.current && event.target === ref.current && onClose()}
    >
      <div className="modal-body">
        <div className="modal-head">
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="Close" onClick={onClose}>✕</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** A name that turns into a text field when clicked. */
export function EditableName(props: {
  value: string;
  label: string;
  maxLength: number;
  onSave: (value: string) => void;
  onEditing?: (editing: boolean) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);
  const editing = draft !== null;

  const start = () => {
    cancelled.current = false;
    setDraft(props.value);
    props.onEditing?.(true);
  };
  const finish = () => {
    const name = draft?.trim();
    if (!cancelled.current && name && name !== props.value) props.onSave(name);
    setDraft(null);
    props.onEditing?.(false);
  };

  if (!editing) {
    return (
      <button type="button" className="name" title={`Rename ${props.label}`} onClick={start}>
        {props.value}
      </button>
    );
  }
  return (
    <input
      className="name-input"
      aria-label={props.label}
      autoFocus
      onFocus={(event) => event.target.select()}
      value={draft}
      maxLength={props.maxLength}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={finish}
      onKeyDown={(event) => {
        if (event.key === 'Escape') cancelled.current = true;
        if (event.key === 'Escape' || event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

/** A one-field form, used to add boards, lists, cards and members. */
export function AddForm(props: {
  label: string;
  button: string;
  maxLength: number;
  type?: 'text' | 'email';
  autoFocus?: boolean;
  onAdd: (value: string) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!value.trim() || busy) return;
    setBusy(true);
    if (await props.onAdd(value.trim())) setValue('');
    setBusy(false);
  };

  return (
    <form
      className="add-form"
      onSubmit={submit}
      onKeyDown={(event) => event.key === 'Escape' && props.onCancel?.()}
    >
      <input
        type={props.type ?? 'text'}
        aria-label={props.label}
        placeholder={props.label}
        maxLength={props.maxLength}
        autoFocus={props.autoFocus}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <div className="row">
        <button className="button primary" disabled={busy || !value.trim()}>{props.button}</button>
        {props.onCancel && (
          <button type="button" className="button ghost" onClick={props.onCancel}>Cancel</button>
        )}
      </div>
    </form>
  );
}
