import { useState, type SubmitEvent } from "react";
import { api, type Card, type List, type OpenBoard } from "./api";
import { BoardList } from "./BoardList";
import { CardDialog } from "./CardDialog";
import { useAttempt } from "./useAttempt";

interface Props {
  board: OpenBoard;
  /** Loads the Board again after its Lists or Cards have changed. */
  onChange: () => Promise<void>;
  /** Shows a saved Card straight away. */
  onCardSaved: (card: Card) => void;
}

/** The Board's Lists side by side, followed by the way to add one, and the open Card over them. */
export function Lists({ board, onChange, onCardSaved }: Props) {
  const [openId, setOpenId] = useState<number>();
  // Gone when the Card, or its List, is no longer on the Board.
  const open = board.lists.flatMap((list) => list.cards).find((card) => card.id === openId);
  const [name, setName] = useState("");
  // One change at a time, so that an older answer cannot put the Lists back in an old order.
  const { error, setError, busy, attempt } = useAttempt();

  function add(event: SubmitEvent) {
    event.preventDefault();
    attempt(async () => {
      await api("POST", `/boards/${board.id}/lists`, { name });
      // Unless the next name has been typed in the meantime.
      setName((typed) => (typed === name ? "" : typed));
      await onChange();
    });
  }

  /** Changes one List, then shows what the server now has. */
  function change(method: "PATCH" | "DELETE", list: List, body?: object, done?: () => void) {
    attempt(async () => {
      await api(method, `/lists/${list.id}`, body);
      done?.();
      await onChange();
    });
  }

  return (
    <section className="lists">
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="list-row">
        {board.lists.length > 0 && (
          <ul aria-label="Lists">
            {board.lists.map((list, index) => (
              <BoardList
                key={list.id}
                list={list}
                members={board.members}
                first={index === 0}
                last={index === board.lists.length - 1}
                busy={busy}
                onRename={(newName, done) => change("PATCH", list, { name: newName }, done)}
                onMove={(by) => change("PATCH", list, { position: index + by })}
                onDelete={() => change("DELETE", list)}
                onCancel={() => setError("")}
                onOpenCard={(card) => setOpenId(card.id)}
                onCardsChange={onChange}
              />
            ))}
          </ul>
        )}
        <form className="add-list" onSubmit={add} noValidate>
          {board.lists.length === 0 && <p>This board has no lists yet. Add one, such as “To do”, to get started.</p>}
          <label>
            Add a list
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <button type="submit" disabled={busy}>
            Add list
          </button>
        </form>
      </div>
      {open && (
        <CardDialog
          key={open.id}
          card={open}
          members={board.members}
          onAssigneeRefused={() => onChange().catch((failure) => setError(failure.message))}
          onSaved={(card) => {
            onCardSaved(card);
            // The change is saved whether or not the Board can be loaded again.
            onChange().catch((failure) => setError(failure.message));
          }}
          onDeleted={() => onChange().catch((failure) => setError(failure.message))}
          onClose={() => setOpenId(undefined)}
        />
      )}
    </section>
  );
}
