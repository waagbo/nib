import { CollisionPriority } from '@dnd-kit/abstract';
import { useDroppable } from '@dnd-kit/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Card, List, User } from '../../shared/api';
import { AddForm } from '../AddForm';
import { RenameForm } from '../RenameForm';
import { BoardCard } from './BoardCard';
import styles from './BoardScreen.module.css';

interface Props {
  list: List;
  cards: Card[];
  members: User[];
  today: string;
  onAddCard: (title: string) => Promise<void>;
  onOpenCard: (card: Card) => void;
  /** Where the list is among the board's lists, and how many there are. */
  listIndex: number;
  listCount: number;
  onRename: (name: string) => Promise<void>;
  onMove: (position: number) => Promise<void>;
  onDelete: () => Promise<void>;
  onNameDiscarded: (typed: string) => void;
}

export function BoardList({ list, cards, members, today, onAddCard, onOpenCard, listIndex, listCount, ...actions }: Props) {
  const [showActions, setShowActions] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const section = useRef<HTMLElement | null>(null);
  /** Moved from here, so the screen should scroll along. */
  const follow = useRef(false);
  // The list itself is a target, so that a card can be dropped where there is no card: an empty
  // list, or below the last one. Low priority, so that a card under the pointer wins.
  const { ref } = useDroppable({ id: list.id, type: 'list', accept: 'card', collisionPriority: CollisionPriority.Low });

  const attach = useCallback(
    (element: HTMLElement | null) => {
      section.current = element;
      ref(element);
    },
    [ref],
  );

  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    section.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [listIndex]);

  async function attempt(what: () => Promise<void>) {
    setBusy(true);
    try {
      await what();
    } catch {
      // The board says what went wrong.
      follow.current = false;
    } finally {
      setBusy(false);
    }
  }

  function move(position: number) {
    follow.current = true;
    void attempt(() => actions.onMove(position));
  }

  function remove() {
    if (window.confirm(`Delete the list “${list.name}” and its cards? This cannot be undone.`)) void attempt(actions.onDelete);
  }

  return (
    <section className={styles.list} ref={attach} aria-label={list.name}>
      {renaming ? (
        <RenameForm
          label="List name"
          name={list.name}
          onSave={actions.onRename}
          onDone={() => setRenaming(false)}
          onDiscarded={actions.onNameDiscarded}
        />
      ) : (
        <div className={styles.listHeader}>
          <h2>{list.name}</h2>
          <button aria-label={`Actions for ${list.name}`} aria-expanded={showActions} onClick={() => setShowActions(!showActions)}>
            ⋯
          </button>
        </div>
      )}
      {showActions && (
        <div className={styles.listActions}>
          <button disabled={busy || listIndex === 0} onClick={() => move(listIndex - 1)}>
            Move left
          </button>
          <button disabled={busy || listIndex === listCount - 1} onClick={() => move(listIndex + 1)}>
            Move right
          </button>
          <button
            disabled={busy}
            onClick={() => {
              setShowActions(false);
              setRenaming(true);
            }}
          >
            Rename
          </button>
          <button disabled={busy} className={styles.delete} onClick={remove}>
            Delete list
          </button>
        </div>
      )}
      <div className={styles.cards}>
        {cards.map((card, index) => (
          <BoardCard
            key={card.id}
            card={card}
            listId={list.id}
            index={index}
            assignee={members.find((member) => member.id === card.assigneeId)?.name}
            today={today}
            onOpen={() => onOpenCard(card)}
          />
        ))}
      </div>
      <AddForm label="New card title" button="Add card" onAdd={onAddCard} />
    </section>
  );
}
