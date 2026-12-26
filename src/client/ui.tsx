import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { User } from '../shared/types';
import { initials } from './logic';
import { navigate } from './router';

export function Link({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return (
    <a
      href={to}
      className={className}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}

export function Avatar({ user }: { user: User }) {
  return (
    <span className="avatar" title={user.name} style={{ background: `hsl(${(user.id * 67) % 360} 55% 40%)` }}>
      {initials(user.name)}
    </span>
  );
}

export function Modal({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click that lands on the dialog itself is a click on the backdrop around it.
      onMouseDown={(event) => event.target === ref.current && onClose()}
    >
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}

/** A heading that turns into a text field when clicked. Enter or leaving saves, Escape cancels. */
export function EditableName({ name, label, onSave }: { name: string; label: string; onSave: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const cancelled = useRef(false);

  if (draft === null) {
    return (
      <button
        type="button"
        className="editable"
        title={`Rename ${label}`}
        onClick={() => {
          cancelled.current = false;
          setDraft(name);
        }}
      >
        {name}
      </button>
    );
  }
  const finish = () => {
    if (!cancelled.current && draft.trim() && draft.trim() !== name) onSave(draft.trim());
    setDraft(null);
  };
  return (
    <input
      autoFocus
      className="editable-input"
      aria-label={`${label} name`}
      value={draft}
      maxLength={100}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={finish}
      onKeyDown={(event) => {
        if (event.key === 'Escape') cancelled.current = true;
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur();
      }}
    />
  );
}

/** A one-field form that empties itself when what it adds was accepted. */
export function AddForm(props: {
  label: string;
  button: string;
  type?: string;
  maxLength: number;
  autoFocus?: boolean;
  onAdd: (value: string) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !value.trim()) return;
    setBusy(true);
    if (await props.onAdd(value.trim())) setValue('');
    setBusy(false);
  }
  return (
    <form className="add-form" onSubmit={submit}>
      <input
        type={props.type ?? 'text'}
        aria-label={props.label}
        placeholder={props.label}
        maxLength={props.maxLength}
        autoFocus={props.autoFocus}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => event.key === 'Escape' && props.onCancel?.()}
      />
      <button type="submit" className="primary">
        {props.button}
      </button>
      {props.onCancel && (
        <button type="button" onClick={props.onCancel}>
          Cancel
        </button>
      )}
    </form>
  );
}
