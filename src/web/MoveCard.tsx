import { useState } from "react";
import type { Card, List } from "./api.js";
import { placeOf } from "./arrangement.js";

interface Props {
  card: Card;
  lists: List[];
  disabled: boolean;
  onMove: (listId: number, position: number) => Promise<void>;
}

/** The "Move to" control on the open Card. */
export function MoveCard({ card, lists, disabled, onMove }: Props) {
  // Only what has been chosen, so the rest follows where the Card is.
  const [chosen, setChosen] = useState<{ listId?: number; position?: number }>({});
  const current = placeOf(lists, card.id);
  if (!current) return null;
  const picked = lists.find((each) => each.id === chosen.listId);
  // Deleted since it was chosen. Say so, rather than quietly aim somewhere else.
  const lost = chosen.listId !== undefined && !picked;
  const list = picked ?? lists.find((each) => each.id === current.listId)!;
  const home = list.id === current.listId;
  // The places it can take: among the other Cards, or after them all.
  const last = home ? list.cards.length - 1 : list.cards.length;
  const wanted = lost ? undefined : chosen.position;
  const position = Math.min(wanted ?? (home ? current.position : last), last);

  async function move() {
    await onMove(list.id, position);
    setChosen({});
  }

  return (
    <fieldset className="move">
      <legend>Move to</legend>
      {lost && (
        <p className="error" role="alert">
          That list is no longer available
        </p>
      )}
      <label>
        List
        <select value={list.id} disabled={disabled} onChange={(e) => setChosen({ listId: Number(e.target.value) })}>
          {lists.map((each) => (
            <option key={each.id} value={each.id}>
              {each.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Position
        <select
          value={position}
          disabled={disabled}
          onChange={(e) => setChosen({ listId: list.id, position: Number(e.target.value) })}
        >
          {Array.from({ length: last + 1 }, (_, place) => (
            <option key={place} value={place}>
              {place + 1}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="quiet"
        disabled={disabled || (home && position === current.position)}
        onClick={move}
      >
        Move
      </button>
    </fieldset>
  );
}
