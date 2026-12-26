import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Card, CardChanges, User } from "./api.js";

interface Props {
  card: Card;
  listName: string;
  /** Who the Card can be assigned to: the Members of the Board. */
  members: User[];
  busy: boolean;
  /** Why the last change was not saved, if it was not. */
  error: string;
  onSave: (changes: CardChanges) => void;
  onDelete: () => void;
  onClose: () => void;
}

/** A Card opened on top of the Board. Nothing changes until Save. */
export function CardDialog({ card, listName, members, busy, error, onSave, onDelete, onClose }: Props) {
  // As they were when the Card was opened: what differs from these is what was edited.
  const [from] = useState({ title: card.title, description: card.description, dueDate: card.dueDate ?? "", assigneeId: card.assigneeId });
  const [to, setTo] = useState(from);
  const [dateError, setDateError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const date = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const shownError = dateError || error;

  // Someone chosen here may since have left the Board. Then what the Card has is shown, and they are not sent.
  const isChoice = (id: number | null) => id === null || members.some((member) => member.id === id);
  const assigneeId = isChoice(to.assigneeId) ? to.assigneeId : card.assigneeId;

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    // Closing, and not only removing, gives the focus back to where it was.
    return () => element.close();
  }, []);

  useEffect(() => {
    errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [shownError]);

  function save(event: FormEvent) {
    event.preventDefault();
    // A half-typed date reads as empty, which would clear the one that is set.
    if (date.current!.validity.badInput) return setDateError("Enter the whole due date, or clear it.");
    setDateError("");
    const changes: CardChanges = {};
    if (to.title !== from.title) changes.title = to.title;
    if (to.description !== from.description) changes.description = to.description;
    if (to.dueDate !== from.dueDate) changes.dueDate = to.dueDate || null;
    if (to.assigneeId !== from.assigneeId && isChoice(to.assigneeId)) changes.assigneeId = to.assigneeId;
    if (Object.keys(changes).length) onSave(changes);
    else onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="card-dialog"
      aria-labelledby="card-heading"
      // Escape is Cancel. Like Cancel, it cannot call back a change that is already being saved.
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      // A browser may close it regardless. An event left over from an earlier closing finds it open.
      onClose={() => !dialog.current?.open && onClose()}
    >
      <form className="panel" onSubmit={save} noValidate>
        <div>
          <h2 id="card-heading">Card</h2>
          <small>In the list “{listName}”</small>
        </div>
        {shownError && (
          <p className="error" role="alert" ref={errorRef}>
            {shownError}
          </p>
        )}
        <label>
          Title
          <input value={to.title} onChange={(e) => setTo({ ...to, title: e.target.value })} />
        </label>
        <label>
          Description
          <textarea rows={6} value={to.description} onChange={(e) => setTo({ ...to, description: e.target.value })} />
        </label>
        <label>
          Assignee
          <select
            value={assigneeId ?? ""}
            onChange={(e) => setTo({ ...to, assigneeId: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">Unassigned</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {/* Two people can have the same name. */}
                {members.some((other) => other.id !== member.id && other.name === member.name)
                  ? `${member.name} (${member.email})`
                  : member.name}
              </option>
            ))}
          </select>
        </label>
        <div className="due">
          <label>
            Due date
            <input ref={date} type="date" value={to.dueDate} onChange={(e) => setTo({ ...to, dueDate: e.target.value })} />
          </label>
          <button
            type="button"
            className="secondary"
            onClick={() => {
              // Also empties a half-typed date, which the value alone does not show.
              date.current!.value = "";
              setTo({ ...to, dueDate: "" });
              setDateError("");
            }}
          >
            Clear date
          </button>
        </div>
        <div className="actions">
          <button type="submit" disabled={busy}>
            Save
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="danger" disabled={busy} onClick={onDelete}>
            Delete
          </button>
        </div>
      </form>
    </dialog>
  );
}
