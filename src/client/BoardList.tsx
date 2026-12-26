import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useRef, useState, type SubmitEvent } from "react";
import type { Card, List, User } from "./api";
import { Cards } from "./Cards";
import { listDragId } from "./useBoardDrag";

interface Props {
  list: List;
  members: User[];
  /** Whether it is the leftmost List. */
  first: boolean;
  /** Whether it is the rightmost List. */
  last: boolean;
  busy: boolean;
  /** Whether a Card's move is being saved. */
  moving: boolean;
  /** Calls `done` once the new name has been saved. */
  onRename: (name: string, done: () => void) => void;
  /** -1 is one place to the left, 1 one place to the right. */
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
  /** Called when renaming is given up. */
  onCancel: () => void;
  onOpenCard: (card: Card) => void;
  /** Loads the Board again after its Cards have changed. */
  onCardsChange: () => Promise<void>;
  /** Called when a Card cannot be added because something it needs is not found. */
  onGone: (message: string) => void;
}

export function BoardList({ list, members, first, last, busy, moving, onRename, onMove, onDelete, onCancel, onOpenCard, onCardsChange, onGone }: Props) {
  // The name being typed, or undefined when not renaming
  const [newName, setNewName] = useState<string>();
  const [menuOpen, setMenuOpen] = useState(false);
  const item = useRef<HTMLLIElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  // The List is dragged by its name. Cards can be dropped anywhere on it, which matters when it has none.
  const { setNodeRef, setActivatorNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: listDragId(list.id),
    data: { listId: list.id },
    disabled: { draggable: busy },
  });

  // The menu closes on Escape, and on a press or a move of the focus outside its List.
  useEffect(() => {
    if (!menuOpen) return;
    const leave = (event: Event) => {
      if (!item.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuOpen(false);
      menuButton.current?.focus();
    };
    document.addEventListener("pointerdown", leave);
    document.addEventListener("focusin", leave);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", leave);
      document.removeEventListener("focusin", leave);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);

  function choose(action: () => void) {
    setMenuOpen(false);
    menuButton.current?.focus();
    action();
  }

  function save(event: SubmitEvent) {
    event.preventDefault();
    onRename(newName!, () => setNewName(undefined));
  }

  function remove() {
    if (window.confirm(`Delete the list “${list.name}” and its cards? This cannot be undone.`)) onDelete();
  }

  return (
    <li
      className={isDragging ? "list dragged" : "list"}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      ref={(element) => {
        item.current = element;
        setNodeRef(element);
      }}
    >
      {newName === undefined ? (
        <div className="list-title">
          <h2 ref={setActivatorNodeRef} {...listeners}>
            {list.name}
          </h2>
          <button
            type="button"
            className="quiet"
            ref={menuButton}
            aria-label={`Menu for ${list.name}`}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            ⋯
          </button>
        </div>
      ) : (
        <form className="list-rename" onSubmit={save} noValidate>
          <label>
            List name
            <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} />
          </label>
          <button type="submit" disabled={busy}>
            Save
          </button>
          <button
            type="button"
            className="quiet"
            disabled={busy}
            onClick={() => {
              setNewName(undefined);
              onCancel();
            }}
          >
            Cancel
          </button>
        </form>
      )}
      {menuOpen && (
        <div className="list-menu">
          <button type="button" className="quiet" onClick={() => choose(() => setNewName(list.name))}>
            Rename list
          </button>
          <button type="button" className="quiet" disabled={busy || first} onClick={() => choose(() => onMove(-1))}>
            Move left
          </button>
          <button type="button" className="quiet" disabled={busy || last} onClick={() => choose(() => onMove(1))}>
            Move right
          </button>
          <button type="button" className="quiet danger" disabled={busy} onClick={() => choose(remove)}>
            Delete list
          </button>
        </div>
      )}
      <Cards list={list} members={members} moving={moving} onOpen={onOpenCard} onChange={onCardsChange} onGone={onGone} />
    </li>
  );
}
