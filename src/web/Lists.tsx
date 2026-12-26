import { useState, type FormEvent } from "react";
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
        <ListColumn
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

interface ColumnProps {
  list: ListWithCards;
  first: boolean;
  last: boolean;
  busy: boolean;
  onRename: (name: string) => Promise<boolean>;
  /** -1 is one to the left, 1 one to the right. */
  onMove: (by: -1 | 1) => void;
  onDelete: () => void;
}

function ListColumn({ list, first, last, busy, onRename, onMove, onDelete }: ColumnProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  /** The name being typed, while renaming. */
  const [newName, setNewName] = useState<string>();

  async function rename(event: FormEvent) {
    event.preventDefault();
    if (await onRename(newName!)) setNewName(undefined);
  }

  /** A choice in the menu closes it. */
  const choose = (action: () => void) => () => {
    setMenuOpen(false);
    action();
  };

  return (
    <section
      className="list"
      aria-label={list.name}
      // Like Cancel, Escape cannot call back a name that is already being saved.
      onKeyDown={(e) => {
        if (e.key !== "Escape" || busy) return;
        setMenuOpen(false);
        setNewName(undefined);
      }}
    >
      {newName === undefined ? (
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
          <input aria-label="Name of the list" value={newName} onChange={(e) => setNewName(e.target.value)} autoFocus />
          <button type="submit" disabled={busy}>
            Save
          </button>
          <button type="button" className="secondary" disabled={busy} onClick={() => setNewName(undefined)}>
            Cancel
          </button>
        </form>
      )}
      {menuOpen && newName === undefined && (
        <div className="list-menu">
          <button className="secondary" disabled={busy} onClick={choose(() => setNewName(list.name))}>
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
