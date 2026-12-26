import { useState, type SubmitEvent } from "react";
import { api, type List, type OpenBoard } from "./api";
import { ListColumn } from "./ListColumn";
import { useAttempt } from "./useAttempt";

interface Props {
  board: OpenBoard;
  /** Loads the Board again after its Lists have changed. */
  onChange: () => Promise<void>;
}

/** The Board's Lists side by side, followed by the way to add one. */
export function Lists({ board, onChange }: Props) {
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
              <ListColumn
                key={list.id}
                list={list}
                first={index === 0}
                last={index === board.lists.length - 1}
                busy={busy}
                onRename={(newName, done) => change("PATCH", list, { name: newName }, done)}
                onMove={(by) => change("PATCH", list, { position: index + by })}
                onDelete={() => change("DELETE", list)}
                onCancel={() => setError("")}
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
    </section>
  );
}
