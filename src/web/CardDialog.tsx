import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Card, CardChanges, ListWithCards, User } from "./api.js";
import { memberName } from "./memberName.js";

interface Props {
  card: Card;
  /** The Board's Lists, in order: where the Card is, and where it can go. */
  lists: ListWithCards[];
  /** Who the Card can be assigned to: the Members of the Board. */
  members: User[];
  busy: boolean;
  /** Why the last change was not saved, if it was not. */
  error: string;
  onSave: (changes: CardChanges) => void;
  /** Answers whether the Card was moved. */
  onMove: (listId: number, position: number) => Promise<boolean>;
  onDelete: () => void;
  onClose: () => void;
}

/** A Card opened on top of the Board. Its fields do not change until Save, and it does not move until Move. */
export function CardDialog({ card, lists, members, busy, error, onSave, onMove, onDelete, onClose }: Props) {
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

  /** Where to move it, as far as chosen. What is not chosen follows where the Card is. */
  const [choice, setChoice] = useState<{ listId?: number; position?: number }>({});
  const listSelect = useRef<HTMLSelectElement>(null);
  const current = lists.find((list) => list.id === card.listId)!;
  // A chosen List may since have been deleted.
  const target = lists.find((list) => list.id === choice.listId) ?? current;
  const positionCount = target.cards.length + (target === current ? 0 : 1);
  // In another List, last unless chosen otherwise.
  const position = Math.min(choice.position ?? (target === current ? card.position : positionCount - 1), positionCount - 1);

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

  async function move(event: FormEvent) {
    event.preventDefault();
    if (await onMove(target.id, position)) setChoice({});
    // The button was disabled meanwhile, which drops the keyboard's place. The message stays in view.
    listSelect.current?.focus({ preventScroll: true });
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
      <div className="panel">
        <div>
          <h2 id="card-heading">Card</h2>
          <small role="status">
            In the list “{current.name}”, position {card.position + 1} of {current.cards.length}
          </small>
        </div>
        {shownError && (
          <p className="error" role="alert" ref={errorRef}>
            {shownError}
          </p>
        )}
        <form className="fields" onSubmit={save} noValidate>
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
                  {memberName(member, members)}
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
        <form className="move" onSubmit={move} noValidate>
          <label className="to-list">
            Move to list
            <select ref={listSelect} value={target.id} onChange={(e) => setChoice({ listId: Number(e.target.value) })}>
              {lists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Position
            <select value={position} onChange={(e) => setChoice({ ...choice, position: Number(e.target.value) })}>
              {Array.from({ length: positionCount }, (_, index) => (
                <option key={index} value={index}>
                  {index + 1}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="secondary" disabled={busy || (target === current && position === card.position)}>
            Move
          </button>
        </form>
      </div>
    </dialog>
  );
}
