import { useState, type FormEvent } from "react";
import { api, type BoardDetails, type Card, type List } from "./api.js";
import { CardDialog } from "./CardDialog.js";
import { useBoardChange } from "./useBoardChange.js";

interface Props {
  board: BoardDetails;
  reload: () => Promise<void>;
  fail: (failure: unknown) => void;
  /** The Board screen is busy with a change of its own. */
  disabled: boolean;
}

export function Lists({ board, reload, fail, disabled }: Props) {
  const { change, problem, busy } = useBoardChange(reload, fail);
  const [name, setName] = useState("");
  // The open Card, as last seen on the Board.
  const [opened, setOpened] = useState<Card>();
  const current = board.lists.flatMap((list) => list.cards).find((card) => card.id === opened?.id);
  if (current && current !== opened) setOpened(current);

  async function add(event: FormEvent) {
    event.preventDefault();
    if (await change(() => api("POST", `/api/boards/${board.id}/lists`, { name }))) setName("");
  }

  return (
    <section aria-label="Lists">
      {problem && (
        <p className="error" role="alert">
          {problem}
        </p>
      )}
      <div className="lists">
        {board.lists.map((list, index) => (
          <ListPanel
            key={list.id}
            list={list}
            isLast={index === board.lists.length - 1}
            change={change}
            disabled={busy || disabled}
            onOpen={setOpened}
          />
        ))}
        <form className="list" onSubmit={add}>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="New list name" placeholder="New list name" />
          <button disabled={busy || disabled}>Add list</button>
        </form>
      </div>
      {opened && (
        <CardDialog
          key={opened.id}
          card={current ?? opened}
          gone={!current}
          reload={reload}
          fail={fail}
          onClose={() => setOpened(undefined)}
        />
      )}
    </section>
  );
}

interface PanelProps {
  list: List;
  isLast: boolean;
  change: (request: () => Promise<unknown>) => Promise<boolean>;
  disabled: boolean;
  onOpen: (card: Card) => void;
}

function ListPanel({ list, isLast, change, disabled, onOpen }: PanelProps) {
  const path = `/api/lists/${list.id}`;
  // The new name while renaming, otherwise undefined.
  const [draft, setDraft] = useState<string>();
  const [title, setTitle] = useState("");

  async function addCard(event: FormEvent) {
    event.preventDefault();
    if (await change(() => api("POST", `${path}/cards`, { title }))) setTitle("");
  }

  async function rename(event: FormEvent) {
    event.preventDefault();
    if (await change(() => api("PATCH", path, { name: draft }))) setDraft(undefined);
  }

  const move = (position: number) => void change(() => api("PATCH", path, { position }));

  function remove() {
    if (!window.confirm(`Delete the list “${list.name}” and all its cards? This can't be undone.`)) return;
    void change(() => api("DELETE", path));
  }

  return (
    <div className="list">
      {draft !== undefined ? (
        <form onSubmit={rename}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} aria-label="List name" autoFocus />
          <button disabled={disabled}>Save</button>
          <button type="button" className="quiet" onClick={() => setDraft(undefined)}>
            Cancel
          </button>
        </form>
      ) : (
        <>
          <h2>{list.name}</h2>
          <div className="actions">
            <button
              className="quiet"
              disabled={disabled || list.position === 0}
              onClick={() => move(list.position - 1)}
              aria-label={`Move ${list.name} left`}
            >
              Move left
            </button>
            <button
              className="quiet"
              disabled={disabled || isLast}
              onClick={() => move(list.position + 1)}
              aria-label={`Move ${list.name} right`}
            >
              Move right
            </button>
            <button className="quiet" onClick={() => setDraft(list.name)} aria-label={`Rename ${list.name}`}>
              Rename
            </button>
            <button className="danger" disabled={disabled} onClick={remove} aria-label={`Delete ${list.name}`}>
              Delete
            </button>
          </div>
        </>
      )}
      {list.cards.length > 0 && (
        <ul className="cards">
          {list.cards.map((card) => (
            <li key={card.id}>
              <button className="card" onClick={() => onOpen(card)}>
                {card.title}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={addCard}>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          aria-label={`New card title in ${list.name}`}
          placeholder="New card title"
        />
        <button disabled={disabled}>Add card</button>
      </form>
    </div>
  );
}
