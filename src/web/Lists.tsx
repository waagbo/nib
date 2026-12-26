import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ListWithCards } from "./api.js";

interface Props {
  lists: ListWithCards[];
  busy: boolean;
  /** Each of these answers whether the change was saved. */
  onAdd: (name: string) => Promise<boolean>;
  onRename: (list: ListWithCards, name: string) => Promise<boolean>;
  onMove: (list: ListWithCards, position: number) => Promise<boolean>;
  onDelete: (list: ListWithCards) => void;
}

/** The Lists of a Board side by side, and a way to add one. */
export function Lists({ lists, busy, onAdd, onRename, onMove, onDelete }: Props) {
  const [name, setName] = useState("");

  async function add(event: FormEvent) {
    event.preventDefault();
    // A refused name stays, to be corrected.
    if (await onAdd(name)) setName("");
  }

  return (
    <div className="lists">
      {lists.map((list, index) => (
        <ListView
          key={list.id}
          list={list}
          first={index === 0}
          last={index === lists.length - 1}
          busy={busy}
          onRename={(newName) => onRename(list, newName)}
          onMove={(by) => void onMove(list, index + by)}
          onDelete={() => onDelete(list)}
        />
      ))}
      <form className="list add-list" onSubmit={add} noValidate>
        <label>
          New list
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name of the list" />
        </label>
        <button type="submit" disabled={busy}>
          Add list
        </button>
      </form>
    </div>
  );
}

interface ListViewProps {
  list: ListWithCards;
  first: boolean;
  last: boolean;
  busy: boolean;
  onRename: (name: string) => Promise<boolean>;
  /** -1 is one to the left, 1 one to the right. */
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
}

function ListView({ list, first, last, busy, onRename, onMove, onDelete }: ListViewProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  /** While renaming: the name as it was when renaming began, and as typed so far. */
  const [renaming, setRenaming] = useState<{ from: string; to: string }>();
  const ref = useRef<HTMLElement>(null);

  // A tap or click elsewhere closes the menu.
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menuOpen]);

  async function rename(event: FormEvent) {
    event.preventDefault();
    // An untouched name is not sent: it could overwrite a colleague's newer one.
    if (renaming!.to === renaming!.from || (await onRename(renaming!.to))) setRenaming(undefined);
  }

  /** A choice in the menu closes it. */
  const choose = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };

  return (
    <section
      ref={ref}
      className="list"
      aria-label={list.name}
      // Like Cancel, Escape cannot call back a name that is already being saved.
      onKeyDown={(e) => {
        if (e.key !== "Escape" || busy) return;
        setMenuOpen(false);
        setRenaming(undefined);
      }}
    >
      {!renaming ? (
        <div className="list-header">
          <h2>{list.name}</h2>
          <button
            className="secondary"
            aria-label={`Menu of ${list.name}`}
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
          >
            ⋯
          </button>
        </div>
      ) : (
        <form className="list-rename" onSubmit={rename} noValidate>
          <input aria-label="Name of the list" value={renaming.to} onChange={(e) => setRenaming({ ...renaming, to: e.target.value })} autoFocus />
          <button type="submit" disabled={busy}>
            Save
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => setRenaming(undefined)}>
            Cancel
          </button>
        </form>
      )}
      {menuOpen && !renaming && (
        <div className="list-menu">
          <button className="secondary" disabled={busy} onClick={choose(() => setRenaming({ from: list.name, to: list.name }))}>
            Rename
          </button>
          <button className="secondary" disabled={busy || first} onClick={choose(() => onMove(-1))}>
            Move left
          </button>
          <button className="secondary" disabled={busy || last} onClick={choose(() => onMove(1))}>
            Move right
          </button>
          <button className="danger" disabled={busy} onClick={choose(onDelete)}>
            Delete
          </button>
        </div>
      )}
    </section>
  );
}
