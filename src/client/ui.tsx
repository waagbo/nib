import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { LoginEnded, messageOf } from "./api.js";
import { useUnsaved } from "./drafts.js";
import { notify } from "./notices.js";
import styles from "./ui.module.css";

/** A dialog that takes the focus, closes with Escape and gives the focus back. */
export function Modal({ label, onClose, children, className = "" }: {
  label: string;
  onClose(): void;
  children: ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => {
      dialog.close();
      // After the screen has caught up: what opened the dialog may be gone.
      setTimeout(() => {
        if (opener?.isConnected && opener !== document.body) opener.focus();
        else document.querySelector<HTMLElement>("dialog[open] h2, main h1")?.focus();
      });
    };
  }, [opener]);
  const close = (event: { preventDefault(): void; stopPropagation(): void }) => {
    event.preventDefault();
    event.stopPropagation();
    onClose();
  };
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={`${styles.dialog} ${className}`}
      onKeyDown={(event) => { if (event.key === "Escape") close(event); }}
      onCancel={close}
    >
      {children}
    </dialog>
  );
}

export function Confirm({ question, action, cancel = "Cancel", onConfirm, onCancel }: {
  question: string;
  action: string;
  cancel?: string;
  onConfirm(): void;
  onCancel(): void;
}) {
  return (
    <Modal label={question} onClose={onCancel}>
      <p>{question}</p>
      <div className={styles.row}>
        <button type="button" onClick={onCancel}>{cancel}</button>
        <button type="button" className="danger" onClick={onConfirm}>{action}</button>
      </div>
    </Modal>
  );
}

/** A button that asks before it deletes. */
export function DeleteButton({ label, name, question, onDelete }: {
  label: string;
  name?: string;
  question: string;
  onDelete(): void;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" className="quiet" aria-label={name} onClick={() => setAsking(true)}>{label}</button>
      {asking && (
        <Confirm question={question} action="Delete" onCancel={() => setAsking(false)}
          onConfirm={() => { setAsking(false); onDelete(); }} />
      )}
    </>
  );
}

/** Runs one request at a time and keeps the message of the one that failed. */
export function useSubmit(onError?: (error: unknown) => unknown) {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => { shown.current = false; };
  }, []);
  async function submit(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (failure) {
      // An ended login shows the login screen, which says enough.
      if (!(failure instanceof LoginEnded)) {
        setError(messageOf(failure));
        // The form may be gone by now; the message still has to be seen.
        if (!shown.current) notify(messageOf(failure));
        await onError?.(failure);
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return { busy, error, submit };
}

/** One field and a button that adds something. */
export function AddForm({ label, button, onAdd, onError, type = "text" }: {
  label: string;
  button: string;
  onAdd(value: string): Promise<void>;
  onError?(error: unknown): unknown;
  type?: string;
}) {
  const [value, setValue] = useState("");
  const { busy, error, submit } = useSubmit(onError);
  useUnsaved(value.trim() ? value : null);
  const id = useId();
  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        const sent = value;
        void submit(async () => {
          await onAdd(sent);
          // What was typed while the request ran stays.
          setValue((now) => (now === sent ? "" : now));
        });
      }}
    >
      <label htmlFor={id} className="visually-hidden">{label}</label>
      <input id={id} type={type} value={value} placeholder={label} autoComplete="off"
        onChange={(event) => setValue(event.target.value)} />
      <button type="submit" disabled={busy}>{busy ? "Saving…" : button}</button>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}

/** The field that replaces a name while it is being changed. */
export function RenameForm({ label, initial, onSave, onError, onDone }: {
  label: string;
  initial: string;
  onSave(name: string): Promise<void>;
  onError(error: unknown): unknown;
  onDone(): void;
}) {
  const [value, setValue] = useState(initial);
  const [asking, setAsking] = useState(false);
  const { busy, error, submit } = useSubmit(onError);
  const changed = value !== initial;
  const discard = useUnsaved(changed ? value : null);
  const latest = useRef(value);
  latest.current = value;
  const id = useId();
  const cancel = () => (changed ? setAsking(true) : onDone());
  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!changed) return onDone();
        const sent = value;
        void submit(async () => {
          await onSave(sent);
          if (latest.current !== sent) return;
          discard();
          onDone();
        });
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || asking) return;
        event.preventDefault();
        cancel();
      }}
    >
      <label htmlFor={id} className="visually-hidden">{label}</label>
      <input id={id} value={value} autoFocus autoComplete="off" onFocus={(e) => e.target.select()}
        onChange={(event) => setValue(event.target.value)} />
      <button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
      <button type="button" onClick={cancel}>Cancel</button>
      {error && <p role="alert" className="error">{error}</p>}
      {asking && (
        <Confirm question="Discard your changes?" action="Discard changes" cancel="Keep editing"
          onCancel={() => setAsking(false)} onConfirm={() => { discard(); onDone(); }} />
      )}
    </form>
  );
}

export function LoadState({ error, what, onRetry }: { error: string | null; what: string; onRetry(): void }) {
  if (!error) return <p role="status">Loading {what}…</p>;
  return (
    <div role="alert">
      <p className="error">Could not load {what}. {error}</p>
      <button type="button" onClick={onRetry}>Try again</button>
    </div>
  );
}
