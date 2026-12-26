import { DndContext, DragOverlay, useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useState, type FormEvent, type ReactNode } from "react";
import { api, type BoardDetails, type Card, type List, type User } from "./api.js";
import { CardDialog } from "./CardDialog.js";
import { formatDate, useToday } from "./dates.js";
import { listDropId, useCardDragging } from "./dragging.js";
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
  const today = useToday();
  // The open Card, as last seen on the Board.
  const [opened, setOpened] = useState<Card>();
  const current = board.lists.flatMap((list) => list.cards).find((card) => card.id === opened?.id);
  if (current && current !== opened) setOpened(current);
  const { lists, draggedId, context } = useCardDragging(board.lists, change);
  const dragged = lists.flatMap((list) => list.cards).find((card) => card.id === draggedId);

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
        <DndContext {...context}>
          {lists.map((list, index) => (
            <ListPanel
              key={list.id}
              list={list}
              members={board.members}
              today={today}
              isLast={index === lists.length - 1}
              change={change}
              disabled={busy || disabled}
              onOpen={setOpened}
            />
          ))}
          {/* Drawn over the page, so the sideways scrolling of the Lists can't cut it off. */}
          <DragOverlay>
            {dragged && <CardFace card={dragged} members={board.members} today={today} onOpen={setOpened} />}
          </DragOverlay>
        </DndContext>
        <form className="list" onSubmit={add}>
          <input value={name} onChange={(e) => setName(e.target.value)} aria-label="New list name" placeholder="New list name" />
          <button disabled={busy || disabled}>Add list</button>
        </form>
      </div>
      {opened && (
        <CardDialog
          key={opened.id}
          card={current ?? opened}
          members={board.members}
          lists={board.lists}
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
  members: User[];
  today: string;
  isLast: boolean;
  change: (request: () => Promise<unknown>) => Promise<boolean>;
  disabled: boolean;
  onOpen: (card: Card) => void;
}

function ListPanel({ list, members, today, isLast, change, disabled, onOpen }: PanelProps) {
  const path = `/api/lists/${list.id}`;
  // The new name while renaming, otherwise undefined.
  const [draft, setDraft] = useState<string>();
  const [title, setTitle] = useState("");
  // The whole List takes drops, so an empty one can.
  const { setNodeRef } = useDroppable({ id: listDropId(list.id) });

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
    <div className="list" ref={setNodeRef}>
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
      <SortableContext items={list.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
        {list.cards.length > 0 && (
          <ul className="cards">
            {list.cards.map((card) => (
              <DraggableCard key={card.id} id={card.id} disabled={disabled}>
                <CardFace card={card} members={members} today={today} onOpen={onOpen} />
              </DraggableCard>
            ))}
          </ul>
        )}
      </SortableContext>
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

/** A place in a List that can be dragged. The keyboard moves Cards with "Move to" on the open Card. */
function DraggableCard({ id, disabled, children }: { id: number; disabled: boolean; children: ReactNode }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return (
    <li
      ref={setNodeRef}
      className={isDragging ? "dragging" : undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...listeners}
    >
      {children}
    </li>
  );
}

interface FaceProps {
  card: Card;
  members: User[];
  today: string;
  onOpen: (card: Card) => void;
}

/** A Card as it shows on the Board. */
function CardFace({ card, members, today, onOpen }: FaceProps) {
  const assignee = members.find((member) => member.id === card.assigneeId);
  const overdue = card.dueDate !== null && card.dueDate < today;
  return (
    <button className={overdue ? "card overdue" : "card"} onClick={() => onOpen(card)}>
      {card.title}
      {(card.dueDate || assignee) && (
        <span className="card-details">
          {card.dueDate && (
            <span className="due">
              {overdue ? "Overdue: " : "Due "}
              {formatDate(card.dueDate)}
            </span>
          )}
          {assignee && <span>{assignee.name}</span>}
        </span>
      )}
    </button>
  );
}
