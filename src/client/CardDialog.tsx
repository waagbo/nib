import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Card, User } from "../shared/types";
import { api, ApiError, messageOf } from "./api";
import { Modal } from "./Modal";
import { setLeaveGuard } from "./nav";
import ui from "./ui.module.css";
import type { Change } from "./useBoard";

type Edits = Partial<Pick<Card, "title" | "description" | "dueDate" | "assigneeId">>;
type Props = { card: Card; members: User[]; change: Change; onClose: () => void };

export function CardDialog({ card, members, change, onClose }: Props) {
  /** Only the fields that differ from the card, so that saving sends nothing else. */
  const [edits, setEdits] = useState<Edits>({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const shown = { ...card, ...edits };
  const changed = Object.keys(edits).length > 0;
  const unsaved = useRef(false);
  unsaved.current = changed;

  const mayDiscard = () => !unsaved.current || confirm("Throw away the text you have not saved?");

  useEffect(() => {
    if (!changed) return;
    setLeaveGuard(mayDiscard);
    return () => setLeaveGuard(null);
  }, [changed]);

  // A member who has left cannot be assigned.
  useEffect(() => {
    if (edits.assigneeId != null && !members.some((member) => member.id === edits.assigneeId)) {
      setEdits(({ assigneeId: _gone, ...rest }) => rest);
    }
  }, [members, edits.assigneeId]);

  function edit<K extends keyof Edits>(field: K, value: Card[K]) {
    setEdits((current) => {
      const next: Edits = { ...current, [field]: value };
      if (value === card[field]) delete next[field];
      return next;
    });
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!changed) return onClose();
    const sent = edits;
    setSaving(true);
    setError("");
    const worked = await change(async () => {
      try {
        await api("PATCH", `/api/cards/${card.id}`, sent);
      } catch (failure) {
        if (!(failure instanceof ApiError && failure.status === 401)) setError(messageOf(failure));
        throw failure;
      }
    });
    setSaving(false);
    if (!worked) return;
    setLeaveGuard(null);
    onClose();
  }

  function close() {
    if (mayDiscard()) onClose();
  }

  function remove() {
    if (!confirm(`Delete the card "${card.title}"? This cannot be undone.`)) return;
    setLeaveGuard(null);
    onClose();
    void change(() => api("DELETE", `/api/cards/${card.id}`));
  }

  return (
    <Modal label="Card" onClose={close}>
      <form className={ui.stack} onSubmit={save}>
        {/* What is typed during a save would not be sent, and would be lost when the card closes. */}
        <fieldset className={ui.fields} disabled={saving}>
          <label>
            Title
            <input value={shown.title} onChange={(e) => edit("title", e.target.value)} required maxLength={200} />
          </label>
          <label>
            Description
            <textarea
              rows={8}
              value={shown.description}
              onChange={(e) => edit("description", e.target.value)}
              maxLength={10_000}
            />
          </label>
          <label>
            Due date
            <input type="date" value={shown.dueDate ?? ""} onChange={(e) => edit("dueDate", e.target.value || null)} />
          </label>
          <label>
            Assigned to
            <select
              value={shown.assigneeId ?? ""}
              onChange={(e) => edit("assigneeId", e.target.value ? Number(e.target.value) : null)}
            >
              <option value="">Nobody</option>
              {members.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
          </label>
        </fieldset>
        {error && (
          <p className={ui.error} role="alert">
            {error}
          </p>
        )}
        <div className={ui.spread}>
          <button type="button" className={ui.danger} onClick={remove}>
            Delete card
          </button>
          <div className={ui.row}>
            <button type="button" onClick={close}>
              Close
            </button>
            <button type="submit" disabled={saving}>
              Save
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
