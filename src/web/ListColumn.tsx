import { useDroppable } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import type { Card } from '../shared/types';
import { InlineForm } from './InlineForm';
import type { Lists } from './moveCard';

export function ListColumn({ list, onAddCard }: { list: Lists[number]; onAddCard: (title: string) => Promise<unknown> }) {
  const { setNodeRef } = useDroppable({ id: `list-${list.id}` });
  return (
    <section className="list" aria-label={list.name}>
      <h2>{list.name}</h2>
      <SortableContext items={list.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="cards" data-testid="cards">
          {list.cards.map((card) => (
            <CardTile key={card.id} card={card} />
          ))}
        </ul>
      </SortableContext>
      <InlineForm label="New card title" button="Add card" onSubmit={onAddCard} />
    </section>
  );
}

function CardTile({ card }: { card: Card }) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: card.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={isDragging ? 'dragging' : undefined}>
      <div className="card" role="button" tabIndex={0} {...listeners}>
        <span data-testid="card-title">{card.title}</span>
      </div>
    </li>
  );
}
