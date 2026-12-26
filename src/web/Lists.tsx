/** The lists of a board side by side, with drag and drop of their cards. */
import { CollisionPriority } from '@dnd-kit/abstract';
import { move } from '@dnd-kit/helpers';
import { DragDropProvider, useDroppable } from '@dnd-kit/react';
import { useSortable } from '@dnd-kit/react/sortable';
import { useRef, useState, type ReactNode } from 'react';
import type { Card, ListWithCards } from '../shared/types.js';
import { AddForm } from './components.js';
import type { Move } from './moveCard.js';

/** The ids of the cards of each list, in order. */
type Order = Record<string, number[]>;

const listKey = (listId: number) => `list-${listId}`;
const orderOf = (lists: ListWithCards[]): Order =>
  Object.fromEntries(lists.map((list) => [listKey(list.id), list.cards.map((card) => card.id)]));

interface Props {
  lists: ListWithCards[];
  /** True while a move is being saved: the next one waits. */
  saving: boolean;
  onMove: (move: Move) => void;
  onAddCard: (listId: number, title: string) => Promise<void>;
  children: ReactNode;
}

export function Lists({ lists, saving, onMove, onAddCard, children }: Props) {
  // The order under the pointer, while a card is being dragged.
  const [dragged, setDragged] = useState<Order>();
  const latest = useRef<Order>({});
  const order = dragged ?? orderOf(lists);
  const cards = new Map(lists.flatMap((list) => list.cards).map((card) => [card.id, card]));

  function drop(cardId: number) {
    for (const list of lists) {
      const position = latest.current[listKey(list.id)]?.indexOf(cardId) ?? -1;
      if (position === -1) continue;
      const card = cards.get(cardId);
      if (card && (card.listId !== list.id || card.position !== position)) onMove({ cardId, listId: list.id, position });
      return;
    }
  }

  return (
    <DragDropProvider
      onDragStart={() => {
        latest.current = orderOf(lists);
        setDragged(latest.current);
      }}
      onDragOver={(event) => {
        latest.current = move(latest.current, event);
        setDragged(latest.current);
      }}
      onDragEnd={(event) => {
        setDragged(undefined);
        if (!event.canceled && event.operation.source) drop(Number(event.operation.source.id));
      }}
    >
      <div className="lists">
        {lists.map((list) => (
          <ListSection key={list.id} list={list} onAddCard={(title) => onAddCard(list.id, title)}>
            {order[listKey(list.id)]?.map((id, index) => {
              const card = cards.get(id);
              return card && <CardItem key={id} card={card} listId={list.id} index={index} disabled={saving} />;
            })}
          </ListSection>
        ))}
        {children}
      </div>
    </DragDropProvider>
  );
}

function ListSection(props: { list: ListWithCards; onAddCard: (title: string) => Promise<void>; children: ReactNode }) {
  const { list } = props;
  // The whole list takes a drop, so that an empty list can. A card under the pointer counts first.
  const { ref } = useDroppable({
    id: listKey(list.id),
    type: 'list',
    accept: 'card',
    collisionPriority: CollisionPriority.Low,
  });
  const empty = !Array.isArray(props.children) || props.children.length === 0;
  return (
    <section ref={ref} className="list" aria-labelledby={`heading-${list.id}`}>
      <h2 id={`heading-${list.id}`}>{list.name}</h2>
      {empty && <p className="empty">No cards</p>}
      <ul>{props.children}</ul>
      <AddForm label="New card" button="Add card" onAdd={props.onAddCard} />
    </section>
  );
}

function CardItem({ card, listId, index, disabled }: { card: Card; listId: number; index: number; disabled: boolean }) {
  // The handle carries the button role for keyboard dragging, so that the item stays a list item.
  const { ref, handleRef, isDragSource } = useSortable({
    id: card.id,
    index,
    group: listKey(listId),
    type: 'card',
    accept: 'card',
    disabled,
  });
  return (
    <li ref={ref} className={isDragSource ? 'card dragging' : 'card'}>
      <div ref={handleRef} className="handle">
        {card.title}
      </div>
    </li>
  );
}
