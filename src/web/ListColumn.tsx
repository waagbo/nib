import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useState, type KeyboardEvent } from 'react';
import type { Card, User } from '../shared/types';
import { api } from './api';
import { isPassed } from './due';
import { InlineForm } from './InlineForm';
import type { Lists } from './moveCard';
import type { BoardActions } from './useBoard';

type Props = {
  list: Lists[number];
  first: boolean;
  last: boolean;
  members: User[];
  actions: BoardActions;
  held: number | undefined;
  onOpen: (cardId: number) => void;
  onKeyDown: (event: KeyboardEvent, cardId: number) => void;
};

export function ListColumn({ list, first, last, members, actions, held, onOpen, onKeyDown }: Props) {
  const { setNodeRef } = useDroppable({ id: `list-${list.id}` });
  const [renaming, setRenaming] = useState(false);
  const { change, attempt } = actions;
  const path = `/lists/${list.id}`;
  const moveTo = (position: number) => attempt(() => api('PATCH', path, { position }));

  function remove() {
    if (window.confirm(`Delete the list “${list.name}” and its cards?`)) void attempt(() => api('DELETE', path));
  }

  return (
    <section className="list" aria-label={list.name}>
      {renaming ? (
        <InlineForm
          label="List name"
          button="Save name"
          initial={list.name}
          scope={`list:${list.id}`}
          onCancel={() => setRenaming(false)}
          onSubmit={(name) => change(() => api('PATCH', path, { name }))}
        />
      ) : (
        <h2>{list.name}</h2>
      )}
      <div className="tools">
        <button onClick={() => setRenaming(true)} aria-label="Rename list" title="Rename list">✎</button>
        <button onClick={() => moveTo(list.position - 1)} disabled={first} aria-label="Move left" title="Move left">←</button>
        <button onClick={() => moveTo(list.position + 1)} disabled={last} aria-label="Move right" title="Move right">→</button>
        <button className="danger" onClick={remove} aria-label="Delete list" title="Delete list">✕</button>
      </div>
      <SortableContext items={list.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="cards" data-testid="cards">
          {list.cards.map((card) => (
            <CardTile
              key={card.id}
              card={card}
              assignee={members.find((member) => member.id === card.assigneeId)}
              held={held === card.id}
              onOpen={onOpen}
              onKeyDown={onKeyDown}
            />
          ))}
        </ul>
      </SortableContext>
      <InlineForm
        label="New card title"
        button="Add card"
        scope={`list:${list.id}`}
        onSubmit={(title) => change(() => api('POST', `${path}/cards`, { title }))}
      />
    </section>
  );
}

type TileProps = { card: Card; assignee?: User; held: boolean; onOpen: Props['onOpen']; onKeyDown: Props['onKeyDown'] };

function CardTile({ card, assignee, held, onOpen, onKeyDown }: TileProps) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: card.id });
  const passed = isPassed(card.dueDate, new Date());
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={isDragging || held ? 'dragging' : undefined}>
      <div
        className="card"
        role="button"
        tabIndex={0}
        data-card={card.id}
        aria-describedby="card-help"
        onClick={() => onOpen(card.id)}
        onKeyDown={(event) => onKeyDown(event, card.id)}
        onContextMenu={(event) => event.preventDefault()}
        {...listeners}
      >
        <span data-testid="card-title">{card.title}</span>
        {(card.dueDate || assignee) && (
          <span className="meta">
            {card.dueDate && (
              <span className={passed ? 'due passed' : 'due'}>
                {passed ? 'Passed: ' : 'Due '}
                {card.dueDate}
              </span>
            )}
            {assignee && <span className="assignee">{assignee.name}</span>}
          </span>
        )}
      </div>
    </li>
  );
}
