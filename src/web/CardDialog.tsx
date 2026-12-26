import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { api, type Card, type List, type User } from "./api.js";
import { MoveCard } from "./MoveCard.js";
import { useBoardChange } from "./useBoardChange.js";

interface Props {
  /** The Card as the Board has it now, or as it was last seen if it is gone. */
  card: Card;
  members: User[];
  lists: List[];
  gone: boolean;
  reload: () => Promise<void>;
  fail: (failure: unknown) => void;
  onClose: () => void;
}

type Fields = Pick<Card, "title" | "description" | "dueDate" | "assigneeId">;

const DISCARD = "Discard your unsaved changes to this card?";

export function CardDialog({ card, members, lists, gone, reload, fail, onClose }: Props) {
  const path = `/api/cards/${card.id}`;
  const { change, problem, busy } = useBoardChange(reload, fail);
  // Only what has been edited, so the rest follows the Board and isn't written back over others' changes.
  const [edits, setEdits] = useState<Partial<Fields>>({});
  // Not ??, because null is an edit: it clears the field.
  const shown = <F extends keyof Fields>(field: F): Fields[F] => (edits[field] !== undefined ? edits[field] : card[field]);
  const title = shown("title");
  const description = shown("description");
  const dueDate = shown("dueDate");
  const assigneeId = shown("assigneeId");
  const dirty = Object.entries(edits).some(([field, edited]) => edited !== undefined && edited !== card[field as keyof Fields]);

  // A field put back as it was is no longer an edit.
  function edit<F extends keyof Fields>(field: F, value: Fields[F]) {
    setEdits((previous) => ({ ...previous, [field]: value === card[field] ? undefined : value }));
  }

  const dialog = useRef<HTMLDialogElement>(null);
  // A request that answers after the dialog was closed must not close whichever is open by then.
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    if (!dialog.current?.open) dialog.current?.showModal();
    return () => {
      mounted.current = false;
    };
  }, []);

  function closeAfterRequest() {
    if (mounted.current) onClose();
  }

  useUnsavedWarning(dirty);

  function close() {
    if (!dirty || window.confirm(DISCARD)) onClose();
  }

  // Handled on the key, because a browser may not let the dialog's cancel event be refused twice.
  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    close();
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    // With nothing to save, stay only to keep showing that the Card is gone.
    if (!dirty) return gone ? undefined : onClose();
    if (await change(() => api("PATCH", path, edits))) closeAfterRequest();
  }

  // At once, not with Save: unsaved changes stay as they are.
  async function move(listId: number, position: number) {
    await change(() => api("POST", `${path}/move`, { listId, position }));
  }

  async function remove() {
    if (!window.confirm(`Delete the card “${card.title}”? This can't be undone.`)) return;
    if (await change(() => api("DELETE", path))) closeAfterRequest();
  }

  return (
    <dialog
      ref={dialog}
      className="card-dialog"
      aria-label={`Card: ${card.title}`}
      onKeyDown={onKeyDown}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      // A browser may close it anyway, on a repeated Escape. Reopening keeps the edits.
      onClose={() => dialog.current?.showModal()}
    >
      <form onSubmit={save}>
        {(problem || gone) && (
          <p className="error" role="alert">
            {problem || "That card is no longer available"}
          </p>
        )}
        <label>
          Title
          <input value={title} readOnly={busy} onChange={(e) => edit("title", e.target.value)} />
        </label>
        <label>
          Description
          <textarea rows={10} value={description} readOnly={busy} onChange={(e) => edit("description", e.target.value)} />
        </label>
        <div className="field">
          <label>
            Due date
            <input
              type="date"
              max="9999-12-31"
              value={dueDate ?? ""}
              readOnly={busy}
              onChange={(e) => edit("dueDate", e.target.value || null)}
            />
          </label>
          {/* Not every browser's date field can be emptied by itself. */}
          {dueDate && (
            <button type="button" className="quiet" disabled={busy} onClick={() => edit("dueDate", null)}>
              Clear due date
            </button>
          )}
        </div>
        <label>
          Assignee
          <select
            value={assigneeId ?? ""}
            disabled={busy}
            onChange={(e) => edit("assigneeId", e.target.value ? Number(e.target.value) : null)}
          >
            <option value="">No one</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} ({member.email})
              </option>
            ))}
            {/* Chosen here, then removed from the Board before saving. */}
            {assigneeId !== null && !members.some((member) => member.id === assigneeId) && (
              <option value={assigneeId}>No longer a Member</option>
            )}
          </select>
        </label>
        {!gone && <MoveCard card={card} lists={lists} disabled={busy} onMove={move} />}
        <div className="buttons">
          <button disabled={busy}>Save</button>
          <button type="button" className="quiet" onClick={close}>
            Close
          </button>
          <button type="button" className="danger" disabled={busy} onClick={remove}>
            Delete card
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** Warns before unsaved changes are lost by leaving the page, by reload or by Back. */
function useUnsavedWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return;
    const from = window.location.hash;
    const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
    // popstate, not hashchange: it comes first, while the dialog is still there to guard. Putting the
    // address back at once means the rest of the app never sees that we left.
    const onPopState = () => {
      if (window.location.hash !== from && !window.confirm(DISCARD)) window.location.hash = from;
    };
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("popstate", onPopState);
    };
  }, [dirty]);
}
