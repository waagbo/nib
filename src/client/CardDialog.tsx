import { useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent } from "react";
import { api, isNotFound, type Card, type List, type User } from "./api";
import { memberName } from "./memberName";
import { MoveCard } from "./MoveCard";

type Field = "title" | "description" | "dueDate" | "assigneeId";

const labels: Record<Field, string> = { title: "Title", description: "Description", dueDate: "Due date", assigneeId: "Assignee" };

const fields = Object.keys(labels) as Field[];

/** Stands for the value of a date that is only partly typed, which has none. */
const partialDate = "partial";

/** The fields as they are typed, where an empty Due date or Assignee is none. */
const typed = (card: Card) => ({
  title: card.title,
  description: card.description,
  dueDate: card.dueDate ?? "",
  assigneeId: String(card.assigneeId ?? ""),
});

/** A field as typed, turned into what the server takes. */
function toRequestValue(field: Field, value: string) {
  if (field === "title" || field === "description") return value;
  if (!value) return null;
  return field === "assigneeId" ? Number(value) : value;
}

interface Props {
  card: Card;
  /** The Board's Members, any of whom can be the Assignee. */
  members: User[];
  /** The Board's Lists, any of which the Card can be moved to. */
  lists: List[];
  /** Whether a move is being saved. */
  moving: boolean;
  /** Why the last move failed, or "". */
  moveError: string;
  onMove: (listId: number, position: number) => void;
  /** Called when the Assignee is refused, since the Members on screen may be out of date. */
  onAssigneeRefused: () => void;
  /** Called with the Card each time a change to it has been saved. */
  onSaved: (card: Card) => void;
  /** Called as the User's deleting of the Card starts, and again with false if it fails. */
  onDeleting: (underWay: boolean) => void;
  /** Called once the Card has been deleted, to close it and load the Board again. */
  onDeleted: () => void;
  /** Called when a change cannot be made because something it needs is not found. */
  onGone: (message: string) => void;
  onClose: () => void;
}

/** The open Card, on top of the Board. Each field saves when the User finishes editing it. */
export function CardDialog({ card, members, lists, moving, moveError, onMove, onAssigneeRefused, onSaved, onDeleting, onDeleted, onGone, onClose }: Props) {
  const [draft, setDraft] = useState(() => typed(card));
  // Why each field that is not saved was refused.
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  // Whether a move is waiting for fields to be saved first.
  const [moveWaiting, setMoveWaiting] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const dueInput = useRef<HTMLInputElement>(null);
  // What the server has, as far as this dialog knows.
  const saved = useRef(typed(card));
  // Saves run one after another, so that an older one cannot overtake a newer one.
  const queue = useRef(Promise.resolve());
  // The values that could not be saved, and those the User has been told of on trying to close.
  const refused = useRef(new Map<Field, string>());
  const warned = useRef(new Map<Field, string>());
  const closing = useRef(false);
  const deleted = useRef(false);
  const alert = useRef<HTMLDivElement>(null);
  const latest = useRef(draft);
  latest.current = draft;

  // Others may change the Card while it is open, which shows when the Board is loaded again.
  useEffect(() => {
    const server = typed(card);
    for (const field of fields) {
      const before = saved.current[field];
      const now = server[field];
      if (now === before) continue;
      saved.current[field] = now;
      // A date that is only partly typed reads as empty, but is being edited all the same.
      if (field === "dueDate" && dueInput.current?.validity.badInput) continue;
      // Unless it has been edited and not yet saved.
      setDraft((current) => (current[field] === before ? { ...current, [field]: now } : current));
    }
  }, [card]);

  useLayoutEffect(() => {
    const shown = dialog.current!;
    shown.showModal();
    return () => {
      // The Card can be taken away without being closed, for example by going Back.
      if (!deleted.current) {
        for (const field of fields) {
          // A change the User chose to close without saving stays unsaved.
          if (warned.current.get(field) !== latest.current[field]) void save(field, latest.current[field]);
        }
      }
      // Closing before it is removed hands the focus back to the Card on the Board.
      shown.close();
    };
    // Only for when the dialog appears and goes. What `save` uses stays the same in between.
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
    // A date that is only partly typed reads as empty, which must not clear the saved one.
    // Looked at now, since the input may have gone by the time the save has its turn.
    const partial = field === "dueDate" && dueInput.current?.validity.badInput;
    queue.current = queue.current.then(async () => {
      if (partial) return refuse(field, partialDate, "Enter the whole date, or clear it");
      if (value === saved.current[field]) return accept(field);
      try {
        const changed = await api<Card>("PATCH", `/cards/${card.id}`, {
          [field]: toRequestValue(field, value),
        });
        const kept = typed(changed)[field];
        saved.current[field] = kept;
        // Shown as the server keeps it, unless more has been typed since.
        setDraft((current) => (current[field] === value ? { ...current, [field]: kept } : current));
        accept(field);
        onSaved(changed);
      } catch (failure) {
        refuse(field, value, (failure as Error).message);
        if (isNotFound(failure)) return onGone(`Change not saved: ${(failure as Error).message}`);
        if (field !== "assigneeId") return;
        // A choice that was not saved must not look like the Card's Assignee.
        const kept = saved.current.assigneeId;
        setDraft((current) => (current.assigneeId === value ? { ...current, assigneeId: kept } : current));
        onAssigneeRefused();
      }
    });
    return queue.current;
  }

  /** Finishes any edit first. Stays open once for each failure, so that it is seen. */
  async function close(event?: SyntheticEvent) {
    event?.preventDefault();
    // Asked again while still saving, which must not count as having seen the outcome.
    if (closing.current) return;
    closing.current = true;
    await Promise.all(fields.map((field) => save(field, draft[field])));
    closing.current = false;
    const unseen = [...refused.current].filter(([field, value]) => warned.current.get(field) !== value);
    warned.current = new Map(refused.current);
    // Already gone, if the User went Back while it was saving.
    if (!dialog.current) return;
    if (!unseen.length) return onClose();
    // It may be scrolled out of view on a small screen.
    requestAnimationFrame(() => alert.current?.scrollIntoView({ block: "nearest" }));
  }

  /** The browser may close the dialog despite `onCancel`, as it does on a second Escape. */
  function reopen() {
    const shown = dialog.current;
    if (!shown?.isConnected || shown.open) return;
    shown.showModal();
    void close();
  }

  async function remove() {
    if (!window.confirm(`Delete the card “${saved.current.title}”? This cannot be undone.`)) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await queue.current;
      onDeleting(true);
      await api("DELETE", `/cards/${card.id}`);
    } catch (failure) {
      setDeleteError((failure as Error).message);
      setDeleting(false);
      onDeleting(false);
      if (isNotFound(failure)) onGone(`Not deleted: ${(failure as Error).message}`);
      return;
    }
    deleted.current = true;
    onDeleted();
  }

  const field = (name: Field) => ({
    value: draft[name],
    onChange: (e: { target: { value: string } }) => setDraft((current) => ({ ...current, [name]: e.target.value })),
    onBlur: (e: { target: { value: string } }) => void save(name, e.target.value),
  });

  /** After any field still being saved, so that the two do not cross. */
  async function move(listId: number, position: number) {
    setMoveWaiting(true);
    await queue.current;
    setMoveWaiting(false);
    onMove(listId, position);
  }

  const messages = [
    ...Object.entries(errors).map(([name, why]) => `${labels[name as Field]} not saved: ${why}`),
    ...(deleteError ? [`Not deleted: ${deleteError}`] : []),
    ...(moveError ? [moveError] : []),
  ];

  return (
    <dialog
      ref={dialog}
      className="card-dialog"
      aria-label="Card"
      // Escape.
      onCancel={close}
      onClose={reopen}
    >
      <div className="card-actions">
        <h2>Card</h2>
        <button
          type="button"
          className="quiet"
          // The second click of a double click is not another attempt.
          onClick={(e) => e.detail < 2 && void close()}
        >
          Close
        </button>
      </div>
      {messages.length > 0 && (
        <div className="error" role="alert" ref={alert}>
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
        Assignee
        <select
          value={draft.assigneeId}
          // Picking someone finishes the edit.
          onChange={(e) => {
            const { value } = e.target;
            setDraft((current) => ({ ...current, assigneeId: value }));
            void save("assigneeId", value);
          }}
        >
          <option value="">Nobody</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {memberName(member, members)}
            </option>
          ))}
        </select>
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
      </div>
      <MoveCard card={card} lists={lists} moving={moving || moveWaiting} onMove={move} />
      <div className="card-actions end">
        <button type="button" className="quiet danger" onClick={remove} disabled={deleting}>
          Delete card
        </button>
      </div>
    </dialog>
  );
}
