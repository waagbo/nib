import { useState, type FormEvent } from "react";
import { LIMITS, type Card, type FullBoard } from "../shared/types";
import { api } from "./api";
import { isOverdue, moveCard } from "./cards";
import type { Change } from "./useBoard";
import { Dialog, ErrorText } from "./ui";

interface Props {
  card: Card;
  board: FullBoard;
  change: Change;
  error: string;
  onClose: () => void;
}

export function CardDialog({ card, board, change, error, onClose }: Props) {
  // What the card was when it was opened; only what the user then changes is sent.
  const [initial] = useState(() => ({
    title: card.title,
    description: card.description,
    dueDate: card.dueDate ?? "",
    assigneeId: String(card.assigneeId ?? ""),
    listId: String(card.listId),
    position: String(card.position),
  }));
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const set = (field: keyof typeof form) => (event: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [field]: event.target.value }));

  const dirty = (Object.keys(form) as (keyof typeof form)[]).some((key) => form[key] !== initial[key]);
  const close = () => (!dirty || confirm("Discard your changes to this card?")) && onClose();

  const target = board.lists.find((l) => l.id === Number(form.listId));
  const places = (target?.cards.filter((c) => c.id !== card.id).length ?? 0) + 1;

  async function save(event: FormEvent) {
    event.preventDefault();
    const fields: Record<string, unknown> = {};
    if (form.title !== initial.title) fields.title = form.title;
    if (form.description !== initial.description) fields.description = form.description;
    if (form.dueDate !== initial.dueDate) fields.dueDate = form.dueDate || null;
    if (form.assigneeId !== initial.assigneeId) fields.assigneeId = form.assigneeId ? Number(form.assigneeId) : null;
    const moved = form.listId !== initial.listId || form.position !== initial.position;
    const listId = Number(form.listId);
    const position = Math.min(Number(form.position), places - 1);

    setBusy(true);
    let ok = true;
    if (Object.keys(fields).length) ok = await change(() => api("PATCH", `/cards/${card.id}`, fields));
    if (ok && moved) {
      ok = await change(
        () => api("POST", `/cards/${card.id}/move`, { listId, position }),
        (b) => moveCard(b, card.id, listId, position),
      );
    }
    setBusy(false);
    // On failure the dialog stays open, with what was typed and the reason.
    if (ok) onClose();
    else setFailed(true);
  }

  function remove() {
    if (!confirm(`Delete the card "${card.title}"?`)) return;
    onClose();
    change(() => api("DELETE", `/cards/${card.id}`));
  }

  return (
    <Dialog title="Card" onClose={close}>
      <form onSubmit={save}>
        <label>
          Title
          <input required maxLength={LIMITS.title} value={form.title} onChange={set("title")} />
        </label>
        <label>
          Description
          <textarea rows={6} maxLength={LIMITS.description} value={form.description} onChange={set("description")} />
        </label>
        <div className="fields">
          <label>
            Due date
            <input type="date" max="9999-12-31" value={form.dueDate} onChange={set("dueDate")} />
            {form.dueDate && isOverdue(form.dueDate) && <small className="error">This date has passed.</small>}
          </label>
          <label>
            Assigned to
            <select value={form.assigneeId} onChange={set("assigneeId")}>
              <option value="">Nobody</option>
              {board.members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name} ({member.email})
                </option>
              ))}
            </select>
          </label>
          <label>
            List
            <select
              value={form.listId}
              onChange={(event) => {
                const listId = event.target.value;
                // Back in its own list it keeps its place; in another it goes last.
                const end = board.lists.find((l) => l.id === Number(listId))?.cards.length ?? 0;
                setForm((f) => ({ ...f, listId, position: listId === initial.listId ? initial.position : String(end) }));
              }}
            >
              {board.lists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Position
            <select value={form.position} onChange={set("position")}>
              {Array.from({ length: places }, (_, i) => (
                <option key={i} value={i}>
                  {i + 1}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ErrorText>{failed ? error : ""}</ErrorText>
        <div className="row">
          <button type="submit" className="primary" disabled={busy || !form.title.trim()}>
            Save
          </button>
          <button type="button" onClick={close}>
            Cancel
          </button>
          <span className="spacer" />
          <button type="button" className="danger" onClick={remove}>
            Delete card
          </button>
        </div>
      </form>
    </Dialog>
  );
}
