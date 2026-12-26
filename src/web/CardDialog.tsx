import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { api, type Card } from "./api.js";
import { useBoardChange } from "./useBoardChange.js";

interface Props {
  /** The Card as the Board has it now, or as it was last seen if it is gone. */
  card: Card;
  reload: () => Promise<void>;
  fail: (failure: unknown) => void;
  onClose: () => void;
}

const DISCARD = "Discard your unsaved changes to this card?";

export function CardDialog({ card, reload, fail, onClose }: Props) {
  const path = `/api/cards/${card.id}`;
  const { change, problem, busy } = useBoardChange(reload, fail);
  // Only what has been edited, so the rest follows the Board and isn't written back over others' changes.
  const [edits, setEdits] = useState<{ title?: string; description?: string }>({});
  const title = edits.title ?? card.title;
  const description = edits.description ?? card.description;
  const dirty = title !== card.title || description !== card.description;

  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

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
    if (!dirty) return onClose();
    if (await change(() => api("PATCH", path, edits))) onClose();
  }

  async function remove() {
    if (!window.confirm(`Delete the card “${card.title}”? This can't be undone.`)) return;
    if (await change(() => api("DELETE", path))) onClose();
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
    >
      <form onSubmit={save}>
        {problem && (
          <p className="error" role="alert">
            {problem}
          </p>
        )}
        <label>
          Title
          <input value={title} onChange={(e) => setEdits({ ...edits, title: e.target.value })} />
        </label>
        <label>
          Description
          <textarea rows={10} value={description} onChange={(e) => setEdits({ ...edits, description: e.target.value })} />
        </label>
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
