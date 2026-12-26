import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useState, type FormEvent } from "react";
import type { User } from "../shared/types";
import { api } from "./api";
import { CardTile } from "./CardTile";
import styles from "./ListColumn.module.css";
import type { Lists } from "./moves";
import ui from "./ui.module.css";
import type { Change } from "./useBoard";

type Props = {
  list: Lists[number];
  index: number;
  count: number;
  members: User[];
  today: string;
  change: Change;
  onOpen: (cardId: number) => void;
};

export function ListColumn({ list, index, count, members, today, change, onOpen }: Props) {
  const { setNodeRef } = useDroppable({ id: `list-${list.id}` });
  const [title, setTitle] = useState("");
  const [name, setName] = useState<string>();

  async function addCard(event: FormEvent) {
    event.preventDefault();
    setTitle("");
    const added = await change(() => api("POST", `/api/lists/${list.id}/cards`, { title }));
    if (!added) setTitle((typed) => typed || title);
  }

  function rename(event: FormEvent) {
    event.preventDefault();
    setName(undefined);
    void change(() => api("PATCH", `/api/lists/${list.id}`, { name }));
  }

  const move = (position: number) => void change(() => api("PATCH", `/api/lists/${list.id}`, { position }));

  function remove() {
    if (!confirm(`Delete the list "${list.name}" and its cards? This cannot be undone.`)) return;
    void change(() => api("DELETE", `/api/lists/${list.id}`));
  }

  return (
    <section ref={setNodeRef} className={styles.list} aria-label={list.name}>
      {name === undefined ? (
        <h2 className={styles.name}>{list.name}</h2>
      ) : (
        <form className={ui.row} onSubmit={rename}>
          <input
            aria-label="Name of the list"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === "Escape" && setName(undefined)}
            required
            maxLength={100}
            autoFocus
          />
          <button type="submit">Save</button>
        </form>
      )}
      <div className={styles.tools}>
        <button onClick={() => move(index - 1)} disabled={index === 0} aria-label="Move left" title="Move left">
          ←
        </button>
        <button
          onClick={() => move(index + 1)}
          disabled={index === count - 1}
          aria-label="Move right"
          title="Move right"
        >
          →
        </button>
        <button onClick={() => setName(list.name)}>Rename</button>
        <button className={ui.danger} onClick={remove}>
          Delete
        </button>
      </div>
      <SortableContext items={list.cards.map((card) => `card-${card.id}`)} strategy={verticalListSortingStrategy}>
        <ul className={styles.cards}>
          {list.cards.map((card) => (
            <CardTile key={card.id} card={card} members={members} today={today} onOpen={onOpen} />
          ))}
        </ul>
      </SortableContext>
      <form className={ui.row} onSubmit={addCard}>
        <input
          aria-label="New card"
          placeholder="New card"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={200}
        />
        <button type="submit">Add card</button>
      </form>
    </section>
  );
}
