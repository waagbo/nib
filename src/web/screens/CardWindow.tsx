import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  closeCard,
  edit,
  editingOf,
  fieldsOf,
  isUnsaved,
  noteDate,
  refuse,
  saveCard,
  subscribe,
} from "../cardDrafts.js";
import type { Change } from "./changes.js";

interface Props {
  boardId: number;
  /** Its deletion is waiting or under way. */
  deleting: boolean;
  onDelete: (change: Change) => void;
}

/** The open card, on top of the board. */
export function CardWindow({ boardId, deleting, onDelete }: Props) {
  const editing = useSyncExternalStore(subscribe, () => editingOf(boardId));
  const dialogRef = useRef<HTMLDivElement>(null);
  const date = useRef<HTMLInputElement>(null);
  const id = editing.card?.id;
  useEffect(() => dialogRef.current?.focus(), [id]);
  // A button that is disabled while it works drops the focus, and with it the
  // Escape key.
  const working = editing.saving || deleting;
  useEffect(() => {
    const focused = document.activeElement;
    if (focused === document.body || focused?.matches(":disabled")) dialogRef.current?.focus();
  }, [working]);

  const { card, saving, error, deleted, partDate } = editing;
  if (!card) return null;
  const values = { ...fieldsOf(card), ...editing.edits };
  const busy = saving || deleting;
  const locked = deleted || deleting;
  /** A date that is only partly typed reads as no date at all. */
  const tellDate = (changedValue: boolean) => noteDate(boardId, date.current!.validity.badInput, changedValue);

  function close() {
    if (busy) return;
    if (isUnsaved(editing) && !confirm("Close the card? What you changed is not saved and will be lost.")) return;
    closeCard(boardId);
  }

  function remove() {
    const warning = isUnsaved(editing) ? " Text you typed there will be lost too." : "";
    if (confirm(`Delete the card "${card!.title}"? This cannot be undone.${warning}`)) {
      onDelete({ kind: "deleteCard", cardId: card!.id, listId: card!.listId, title: card!.title });
    }
  }

  return (
    // A press beside the window does not take the focus from it.
    <div
      className="card-overlay"
      onMouseDown={(event) => event.target === event.currentTarget && event.preventDefault()}
    >
      <div
        className="card-window"
        role="dialog"
        aria-labelledby="card-heading"
        tabIndex={-1}
        ref={dialogRef}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.nativeEvent.isComposing) close();
        }}
      >
        <h2 id="card-heading">Card</h2>
        {deleted && (
          <p role="alert" className="error">
            This card no longer exists
            {isUnsaved(editing) ? ", so your changes are not saved. You can still copy what you typed." : "."}
          </p>
        )}
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (deleting) return;
            if (partDate === "typing") return refuse(boardId, "Not saved: the due date is not complete");
            void saveCard(boardId);
          }}
        >
          <label htmlFor="card-title">Title</label>
          <input
            id="card-title"
            value={values.title}
            readOnly={locked}
            onChange={(event) => edit(boardId, "title", event.target.value)}
          />
          <label htmlFor="card-description">Description</label>
          <textarea
            id="card-description"
            rows={8}
            value={values.description}
            readOnly={locked}
            onChange={(event) => edit(boardId, "description", event.target.value)}
          />
          <label htmlFor="card-due">Due date</label>
          <input
            id="card-due"
            type="date"
            max="9999-12-31"
            ref={date}
            value={values.dueDate}
            readOnly={locked}
            onChange={(event) => {
              edit(boardId, "dueDate", event.target.value);
              tellDate(true);
            }}
            // A partly typed date makes no change event.
            onKeyUp={() => tellDate(false)}
            onBlur={() => tellDate(false)}
          />
          {partDate === "lost" && (
            <p role="alert" className="error">
              The due date you had partly typed was not kept.
            </p>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {deleting && <p role="status">Deleting…</p>}
          <div className="actions">
            <button disabled={busy || deleted}>{saving ? "Saving…" : "Save"}</button>
            <button type="button" disabled={busy} onClick={close}>
              Close
            </button>
            <button type="button" className="delete" disabled={locked} onClick={remove}>
              Delete card
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
