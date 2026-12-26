import { useState, type SubmitEvent } from "react";
import { api, type Card, type List, type User } from "./api";
import { formatDueDate, useToday } from "./dueDate";
import { memberName } from "./memberName";
import { useAttempt } from "./useAttempt";

interface Props {
  list: List;
  /** The Board's Members, to name each Card's Assignee. */
  members: User[];
  onOpen: (card: Card) => void;
  /** Loads the Board again after its Cards have changed. */
  onChange: () => Promise<void>;
}

/** A List's Cards, followed by the way to add one. */
export function Cards({ list, members, onOpen, onChange }: Props) {
  const [title, setTitle] = useState("");
  const { error, busy, attempt } = useAttempt();
  const today = useToday();

  function add(event: SubmitEvent) {
    event.preventDefault();
    attempt(async () => {
      await api("POST", `/lists/${list.id}/cards`, { title });
      // Unless the next title has been typed in the meantime.
      setTitle((typed) => (typed === title ? "" : typed));
      await onChange();
    });
  }

  return (
    <>
      {list.cards.length > 0 && (
        <ul className="cards" aria-label={`Cards in ${list.name}`}>
          {list.cards.map((card) => {
            const overdue = card.dueDate !== null && card.dueDate < today;
            const assignee = members.find((member) => member.id === card.assigneeId);
            return (
              <li key={card.id}>
                <button type="button" className={overdue ? "card overdue" : "card"} onClick={() => onOpen(card)}>
                  <span>{card.title}</span>
                  {card.dueDate && (
                    <span className="due">
                      {overdue ? "Overdue: " : "Due "}
                      {formatDueDate(card.dueDate)}
                    </span>
                  )}
                  {assignee && <span className="assignee">{memberName(assignee, members)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <form className="add-card" onSubmit={add} noValidate>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <input
          aria-label={`Add a card to ${list.name}`}
          placeholder="Add a card"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <button type="submit" className="quiet" aria-label={`Add card to ${list.name}`} disabled={busy}>
          Add
        </button>
      </form>
    </>
  );
}
