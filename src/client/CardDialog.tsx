import { useLayoutEffect, useRef, useState, type SyntheticEvent } from "react";
import { api, type Card } from "./api";

type Field = "title" | "description" | "dueDate";

const names: Record<Field, string> = { title: "Title", description: "Description", dueDate: "Due date" };

/** The fields as they are typed, where an empty Due date is none. */
const typed = (card: Card) => ({ title: card.title, description: card.description, dueDate: card.dueDate ?? "" });

interface Props {
  card: Card;
  /** Called with the Card each time a change to it has been saved. */
  onSaved: (card: Card) => void;
  /** Loads the Board again once the Card has been deleted. */
  onDeleted: () => Promise<void>;
  onClose: () => void;
}

/** The open Card, on top of the Board. Each field saves when the User finishes editing it. */
export function CardDialog({ card, onSaved, onDeleted, onClose }: Props) {
  const [draft, setDraft] = useState(() => typed(card));
  // Why each field that is not saved was refused.
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const dueInput = useRef<HTMLInputElement>(null);
  // What the server has, as far as this dialog knows.
  const saved = useRef(typed(card));
  // Saves run one after another, so that an older one cannot overtake a newer one.
  const queue = useRef(Promise.resolve());
  // The values that could not be saved, and those the User has been told of on trying to close.
  const refused = useRef(new Map<Field, string>());
  const warned = useRef(new Map<Field, string>());

  useLayoutEffect(() => {
    const shown = dialog.current!;
    shown.showModal();
    // Closing before it is removed hands the focus back to the Card on the Board.
    return () => shown.close();
  }, []);

  function refuse(field: Field, value: string, why: string) {
    refused.current.set(field, value);
    setErrors((current) => ({ ...current, [field]: why }));
  }

  function accept(field: Field) {
    refused.current.delete(field);
    warned.current.delete(field);
    setErrors(({ [field]: _, ...others }) => others);
  }

  /** Saves a field, if it differs from what the server has. */
  function save(field: Field, value: string) {
    queue.current = queue.current.then(async () => {
      // A date that is only partly typed reads as empty, which must not clear the saved one.
      if (field === "dueDate" && dueInput.current?.validity.badInput) {
        return refuse(field, "partial", "Enter the whole date, or clear it");
      }
      if (value === saved.current[field]) return accept(field);
      try {
        const changed = await api<Card>("PATCH", `/cards/${card.id}`, {
          [field]: field === "dueDate" ? value || null : value,
        });
        const kept = typed(changed)[field];
        saved.current[field] = kept;
        // Shown as the server keeps it, unless more has been typed since.
        setDraft((current) => (current[field] === value ? { ...current, [field]: kept } : current));
        accept(field);
        onSaved(changed);
      } catch (failure) {
        refuse(field, value, (failure as Error).message);
      }
    });
    return queue.current;
  }

  /** Finishes any edit first. Stays open once for each failure, so that it is seen. */
  async function close(event?: SyntheticEvent) {
    event?.preventDefault();
    await Promise.all((Object.keys(names) as Field[]).map((field) => save(field, draft[field])));
    const unseen = [...refused.current].filter(([field, value]) => warned.current.get(field) !== value);
    warned.current = new Map(refused.current);
    if (!unseen.length) onClose();
  }

  async function remove() {
    if (!window.confirm(`Delete the card “${saved.current.title}”? This cannot be undone.`)) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await queue.current;
      await api("DELETE", `/cards/${card.id}`);
      await onDeleted();
      onClose();
    } catch (failure) {
      setDeleteError((failure as Error).message);
      setDeleting(false);
    }
  }

  const field = (name: Field) => ({
    value: draft[name],
    onChange: (e: { target: { value: string } }) => setDraft((current) => ({ ...current, [name]: e.target.value })),
    onBlur: (e: { target: { value: string } }) => void save(name, e.target.value),
  });

  const messages = [
    ...Object.entries(errors).map(([name, why]) => `${names[name as Field]} not saved: ${why}`),
    ...(deleteError ? [`Not deleted: ${deleteError}`] : []),
  ];

  return (
    <dialog
      ref={dialog}
      className="card-dialog"
      aria-label="Card"
      // Escape.
      onCancel={close}
      // Closed by the browser itself, which it may do on a second Escape.
      onClose={() => !dialog.current?.open && onClose()}
    >
      <div className="card-actions">
        <h2>Card</h2>
        <button type="button" className="quiet" onClick={close}>
          Close
        </button>
      </div>
      {messages.length > 0 && (
        <div className="error" role="alert">
          {messages.map((message) => (
            <div key={message}>{message}</div>
          ))}
        </div>
      )}
      <label>
        Title
        <input {...field("title")} onKeyDown={(e) => e.key === "Enter" && void save("title", draft.title)} />
      </label>
      <label>
        Description
        <textarea rows={6} {...field("description")} />
      </label>
      <label>
        Due date
        <input
          type="date"
          max="9999-12-31"
          ref={dueInput}
          {...field("dueDate")}
          onKeyDown={(e) => e.key === "Enter" && void save("dueDate", e.currentTarget.value)}
        />
      </label>
      <div className="card-actions">
        <button
          type="button"
          className="quiet"
          onClick={() => {
            // Also empties a date that is only partly typed, which a new value of "" would not.
            dueInput.current!.value = "";
            setDraft((current) => ({ ...current, dueDate: "" }));
            void save("dueDate", "");
          }}
        >
          Clear due date
        </button>
        <button type="button" className="quiet danger" onClick={remove} disabled={deleting}>
          Delete card
        </button>
      </div>
    </dialog>
  );
}
