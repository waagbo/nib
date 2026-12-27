import { useEffect, useRef, useSyncExternalStore } from "react";
import {
  closeCard,
  edit,
  editingOf,
  fieldsOf,
  isChanged,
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
  const window_ = useRef<HTMLDivElement>(null);
  const date = useRef<HTMLInputElement>(null);
  const id = editing.card?.id;
  useEffect(() => window_.current?.focus(), [id]);

  const { card, saving, error, gone } = editing;
  if (!card) return null;
  const values = { ...fieldsOf(card), ...editing.edits };
  const busy = saving || deleting;
  const locked = gone || deleting;
  /** A date that is only partly typed reads as no date at all. */
  const halfDate = () => date.current?.validity.badInput === true;

  function close() {
    if (busy) return;
    const unsaved = isChanged(editing) || halfDate();
    if (unsaved && !confirm("Close the card? What you changed is not saved and will be lost.")) return;
    closeCard(boardId);
  }

  function remove() {
    const warning = isChanged(editing) ? " Text you typed there will be lost too." : "";
    if (confirm(`Delete the card "${card!.title}"? This cannot be undone.${warning}`)) {
      onDelete({ kind: "deleteCard", cardId: card!.id, listId: card!.listId, title: card!.title });
    }
  }

  return (
    <div className="card-overlay">
      <div
        className="card-window"
        role="dialog"
        aria-labelledby="card-heading"
        tabIndex={-1}
        ref={window_}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !event.nativeEvent.isComposing) close();
        }}
      >
        <h2 id="card-heading">Card</h2>
        {gone && (
          <p role="alert" className="error">
            This card no longer exists
            {isChanged(editing) ? ", so your changes are not saved. You can still copy what you typed." : "."}
          </p>
        )}
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (deleting) return;
            if (halfDate()) return refuse(boardId, "Not saved: the due date is not complete");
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
            onChange={(event) => edit(boardId, "dueDate", event.target.value)}
          />
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          {deleting && <p role="status">Deleting…</p>}
          <div className="actions">
            <button disabled={busy || gone}>{saving ? "Saving…" : "Save"}</button>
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
