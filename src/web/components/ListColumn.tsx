import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useState, type FormEvent } from 'react';
import { LIMITS, type FullBoard, type User } from '../../shared/types';
import { api } from '../api';
import type { Change } from '../useBoard';
import { CardTile } from './CardTile';
import styles from './ListColumn.module.css';

interface Props {
  list: FullBoard['lists'][number];
  first: boolean;
  last: boolean;
  members: User[];
  today: string;
  onOpen: (cardId: number) => void;
  change: (change: Change) => Promise<string | null>;
}

export function ListColumn({ list, first, last, members, today, onOpen, change }: Props) {
  const { setNodeRef } = useDroppable({ id: `list-${list.id}`, data: { listId: list.id } });
  const [title, setTitle] = useState('');
  const [name, setName] = useState<string | null>(null);

  async function addCard(event: FormEvent) {
    event.preventDefault();
    const added = title.trim();
    if (!added) return;
    setTitle('');
    const problem = await change({
      request: () => api('POST', `/lists/${list.id}/cards`, { title: added }),
    });
    // Give the text back, unless something new has been typed.
    if (problem) setTitle((current) => current || added);
  }

  async function rename() {
    const next = name?.trim();
    setName(null);
    if (next && next !== list.name) {
      await change({ request: () => api('PATCH', `/lists/${list.id}`, { name: next }) });
    }
  }

  function menuAction(event: React.MouseEvent<HTMLButtonElement>, action: () => void) {
    event.currentTarget.closest('details')!.open = false;
    action();
  }

  const moveTo = (position: number) =>
    void change({ request: () => api('PATCH', `/lists/${list.id}`, { position }) });

  return (
    <section ref={setNodeRef} className={styles.list} aria-label={list.name}>
      <div className={styles.head}>
        {name === null ? (
          <h2>
            <button className={styles.name} title="Rename list" onClick={() => setName(list.name)}>
              {list.name}
            </button>
          </h2>
        ) : (
          <input
            aria-label="List name"
            autoFocus
            value={name}
            maxLength={LIMITS.name}
            onChange={(event) => setName(event.target.value)}
            onBlur={rename}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void rename();
              if (event.key === 'Escape') setName(null);
            }}
          />
        )}
        <details
          className={styles.menu}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false;
          }}
        >
          <summary aria-label={`Actions for ${list.name}`}>⋯</summary>
          {/* tabIndex lets the click keep focus here, also in browsers that do not focus buttons. */}
          <div tabIndex={-1}>
            <button disabled={first} onClick={(e) => menuAction(e, () => moveTo(list.position - 1))}>
              Move left
            </button>
            <button disabled={last} onClick={(e) => menuAction(e, () => moveTo(list.position + 1))}>
              Move right
            </button>
            <button
              className="danger"
              onClick={(e) =>
                menuAction(e, () => {
                  if (window.confirm(`Delete the list "${list.name}" and all its cards?`)) {
                    void change({ request: () => api('DELETE', `/lists/${list.id}`) });
                  }
                })
              }
            >
              Delete list
            </button>
          </div>
        </details>
      </div>
      <SortableContext items={list.cards.map((c) => `card-${c.id}`)} strategy={verticalListSortingStrategy}>
        <ul className={styles.cards}>
          {list.cards.map((card) => (
            <CardTile
              key={card.id}
              card={card}
              assignee={members.find((m) => m.id === card.assigneeId)}
              today={today}
              onOpen={() => onOpen(card.id)}
            />
          ))}
        </ul>
      </SortableContext>
      <form className={styles.add} onSubmit={addCard}>
        <input
          aria-label={`New card in ${list.name}`}
          placeholder="Add a card"
          value={title}
          maxLength={LIMITS.title}
          enterKeyHint="done"
          onChange={(event) => setTitle(event.target.value)}
        />
        <button>Add</button>
      </form>
    </section>
  );
}
