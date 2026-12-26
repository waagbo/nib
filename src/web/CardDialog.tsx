import { useEffect, useRef, useState, type FormEvent } from "react";
import { limits, type Card, type User } from "../shared/types.js";
import { api } from "./api.js";
import type { Change } from "./types.js";

export function CardDialog(props: { card: Card; members: User[]; change: Change; onClose: () => void }) {
  const { card, change, onClose } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const [opened] = useState(card);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const next = {
      title: String(form.get("title")),
      description: String(form.get("description")),
      dueDate: String(form.get("dueDate")) || null,
      assigneeId: Number(form.get("assigneeId")) || null,
    };
    // Send only what was edited here, so others' changes to the rest survive.
    const edited = Object.fromEntries(
      Object.entries(next).filter(([key, value]) => value !== opened[key as keyof typeof next]),
    );
    if (!Object.keys(edited).length) return onClose();
    setFailed(false);
    if (await change(() => api("PATCH", `/cards/${card.id}`, edited))) onClose();
    else setFailed(true);
  }

  async function remove() {
    if (!confirm(`Delete the card "${card.title}"?`)) return;
    if (await change(() => api("DELETE", `/cards/${card.id}`))) onClose();
    else setFailed(true);
  }

  return (
    <dialog ref={dialog} onClose={onClose} aria-label="Card">
      <form onSubmit={save}>
        <label>
          Title
          <input name="title" required maxLength={limits.title} defaultValue={opened.title} />
        </label>
        <label>
          Description
          <textarea name="description" rows={6} maxLength={limits.description} defaultValue={opened.description} />
        </label>
        <div className="row">
          <label>
            Due date
            <input name="dueDate" type="date" defaultValue={opened.dueDate ?? ""} />
          </label>
          <label>
            Assigned to
            <select name="assigneeId" defaultValue={opened.assigneeId ?? ""}>
              <option value="">Nobody</option>
              {props.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {failed && (
          <p className="error" role="alert">
            That did not work. Close the card to see why.
          </p>
        )}
        <div className="actions">
          <button type="button" className="danger" onClick={remove}>
            Delete card
          </button>
          <button type="button" className="quiet" onClick={onClose}>
            Cancel
          </button>
          <button>Save</button>
        </div>
      </form>
    </dialog>
  );
}
