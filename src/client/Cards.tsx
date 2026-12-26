import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState, type SubmitEvent } from "react";
import { api, isNotFound, type Card, type List, type User } from "./api";
import { cardClass, CardFace } from "./CardFace";
import { useToday } from "./dueDate";
import { useAttempt } from "./useAttempt";

interface Props {
  list: List;
  /** The Board's Members, to name each Card's Assignee. */
  members: User[];
  /** Whether a move is being saved, during which no other can be started. */
  moving: boolean;
  onOpen: (card: Card) => void;
  /** Loads the Board again after its Cards have changed. */
  onChange: () => Promise<void>;
  /** Called when a Card cannot be added because something it needs is not found. */
  onGone: (message: string) => void;
}

/** A List's Cards, followed by the way to add one. */
export function Cards({ list, members, moving, onOpen, onChange, onGone }: Props) {
  const [title, setTitle] = useState("");
  const { error, busy, attempt } = useAttempt();
  const today = useToday();

  function add(event: SubmitEvent) {
    event.preventDefault();
    attempt(async () => {
      try {
        await api("POST", `/lists/${list.id}/cards`, { title });
      } catch (failure) {
        if (!isNotFound(failure)) throw failure;
        return onGone(`Card not added: ${(failure as Error).message}`);
      }
      // Unless the next title has been typed in the meantime.
      setTitle((typed) => (typed === title ? "" : typed));
      await onChange();
    });
  }

  return (
    <>
      <SortableContext items={list.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
        {list.cards.length > 0 && (
          <ul className="cards" aria-label={`Cards in ${list.name}`}>
            {list.cards.map((card) => (
              <SortableCard
                key={card.id}
                card={card}
                members={members}
                today={today}
                moving={moving}
                onOpen={onOpen}
              />
            ))}
          </ul>
        )}
      </SortableContext>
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

interface SortableCardProps {
  card: Card;
  members: User[];
  today: string;
  moving: boolean;
  onOpen: (card: Card) => void;
}

/** A Card on the Board, which opens when clicked and moves when dragged. */
function SortableCard({ card, members, today, moving, onOpen }: SortableCardProps) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: card.id,
    data: { listId: card.listId },
    disabled: moving,
  });
  return (
    <li
      ref={setNodeRef}
      className={isDragging ? "dragged" : undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button type="button" className={cardClass(card, today)} data-card={card.id} {...listeners} onClick={() => onOpen(card)}>
        <CardFace card={card} members={members} today={today} />
      </button>
    </li>
  );
}
