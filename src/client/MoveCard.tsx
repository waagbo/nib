import { useState } from "react";
import type { Card, List } from "./api";

interface Props {
  card: Card;
  /** The Board's Lists, in order. */
  lists: List[];
  /** Whether a move is being saved. */
  moving: boolean;
  onMove: (listId: number, position: number) => void;
}

/** The way to move a Card without dragging it. */
export function MoveCard({ card, lists, moving, onMove }: Props) {
  // The place picked, or undefined to show where the Card is.
  const [picked, setPicked] = useState<{ listId: number; position: number }>();
  const list = lists.find((each) => each.id === (picked?.listId ?? card.listId));
  // A picked List can be deleted meanwhile.
  const target = list ?? lists.find((each) => each.id === card.listId)!;
  const otherCards = (of: List) => of.cards.filter((each) => each.id !== card.id).length;
  const defaultPosition = (of: List) => (of.id === card.listId ? card.position : otherCards(of));
  const position = picked && picked.listId === target.id ? Math.min(picked.position, otherCards(target)) : defaultPosition(target);

  return (
    <fieldset className="move-card">
      <legend>Move to list / position</legend>
      <label>
        List
        <select
          value={target.id}
          onChange={(e) => {
            const chosen = lists.find((each) => each.id === Number(e.target.value))!;
            setPicked({ listId: chosen.id, position: defaultPosition(chosen) });
          }}
        >
          {lists.map((each) => (
            <option key={each.id} value={each.id}>
              {each.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Position
        <select value={position} onChange={(e) => setPicked({ listId: target.id, position: Number(e.target.value) })}>
          {Array.from({ length: otherCards(target) + 1 }, (_, index) => (
            <option key={index} value={index}>
              {index + 1}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="quiet"
        disabled={moving}
        onClick={() => {
          setPicked(undefined);
          onMove(target.id, position);
        }}
      >
        Move
      </button>
    </fieldset>
  );
}
