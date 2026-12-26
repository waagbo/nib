import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { message } from "./api";

/** State for a form that sends one request: whether it is busy, and what went wrong. */
export function useSubmit(action: () => Promise<unknown>) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, submit };
}

export const ErrorText = ({ children }: { children: string }) =>
  children ? (
    <p className="error" role="alert">
      {children}
    </p>
  ) : null;

/** A modal dialog. The browser keeps focus inside it and closes it on Escape. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      // A click on the dialog element itself is a click on the backdrop around its content.
      onMouseDown={(event) => event.target === ref.current && onClose()}
    >
      <div className="dialog-body">
        <header>
          <h2>{title}</h2>
          <button type="button" className="icon" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/** A name that turns into a text box when clicked. */
export function EditableName({ value, label, onSave }: { value: string; label: string; onSave: (v: string) => void }) {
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
          setDraft(value);
        }}
      >
        {value}
      </button>
    );
  }
  function finish() {
    const name = draft!.trim();
    setDraft(null);
    if (!cancelled.current && name && name !== value) onSave(name);
  }
  return (
    <input
      className="editable-input"
      aria-label={`Name of ${label}`}
      autoFocus
      maxLength={100}
      value={draft}
      onFocus={(event) => event.target.select()}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={finish}
      onKeyDown={(event) => {
        if (event.key === "Escape") cancelled.current = true;
        if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
      }}
    />
  );
}

/** A button that opens into a one-field form for adding something. */
export function Composer(props: {
  open: string;
  placeholder: string;
  submit: string;
  maxLength: number;
  onAdd: (value: string) => void;
}) {
  const [value, setValue] = useState<string | null>(null);
  if (value === null) {
    return (
      <button type="button" className="add" onClick={() => setValue("")}>
        + {props.open}
      </button>
    );
  }
  return (
    <form
      className="composer"
      onSubmit={(event) => {
        event.preventDefault();
        if (!value.trim()) return;
        props.onAdd(value.trim());
        setValue("");
      }}
      // Closes when focus leaves an empty form.
      onBlur={(event) => !value.trim() && !event.currentTarget.contains(event.relatedTarget) && setValue(null)}
      onKeyDown={(event) => event.key === "Escape" && setValue(null)}
    >
      <input
        autoFocus
        aria-label={props.placeholder}
        placeholder={props.placeholder}
        maxLength={props.maxLength}
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <div className="row">
        <button type="submit" className="primary">
          {props.submit}
        </button>
        <button type="button" onClick={() => setValue(null)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => [...word][0]!.toUpperCase())
    .join("");

export const Avatar = ({ id, name }: { id: number; name: string }) => (
  <span className="avatar" style={{ background: `hsl(${(id * 137) % 360} 55% 38%)` }} title={name} aria-label={name}>
    {initials(name)}
  </span>
);
