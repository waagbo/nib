import { useRef, useState, type FormEvent } from "react";

/** One input and a button. The input is cleared when `onAdd` succeeds. */
export function AddForm(props: {
  label: string;
  button: string;
  maxLength: number;
  type?: "text" | "email";
  onAdd: (value: string) => Promise<boolean>;
}) {
  const [value, setValue] = useState("");
  const busy = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const sent = value;
    if (!sent.trim() || busy.current) return;
    busy.current = true;
    // Text typed while waiting is kept.
    if (await props.onAdd(sent)) setValue((now) => (now === sent ? "" : now));
    busy.current = false;
  }

  return (
    <form className="add" onSubmit={submit}>
      <input
        aria-label={props.label}
        placeholder={props.label}
        type={props.type ?? "text"}
        maxLength={props.maxLength}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button>{props.button}</button>
    </form>
  );
}

/** A name that turns into an input when clicked. Enter saves, Escape cancels. */
export function EditableName(props: {
  value: string;
  label: string;
  maxLength: number;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string>();
  const cancelled = useRef(false);

  if (draft === undefined) {
    return (
      <button
        className="name"
        title={props.label}
        onClick={() => {
          cancelled.current = false;
          setDraft(props.value);
        }}
      >
        {props.value}
      </button>
    );
  }
  return (
    <input
      autoFocus
      aria-label={props.label}
      maxLength={props.maxLength}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Escape") cancelled.current = true;
        if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
      }}
      onBlur={() => {
        const name = draft.trim();
        if (!cancelled.current && name && name !== props.value) props.onSave(name);
        setDraft(undefined);
      }}
    />
  );
}
