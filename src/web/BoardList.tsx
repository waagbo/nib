import { Draggable, Droppable } from '@hello-pangea/dnd';
import { MAX_LENGTH } from '../shared/limits.js';
import type { BoardContents, User } from '../shared/types.js';
import { AddForm } from './AddForm.js';
import styles from './BoardScreen.module.css';
import { CardFace } from './CardFace.js';
import { NameBar } from './NameBar.js';

interface Props {
  list: BoardContents['lists'][number];
  /** Where the list stands on the board. */
  index: number;
  members: User[];
  today: string;
  onOpenCard: (cardId: number) => void;
  onAddCard: (title: string) => Promise<boolean>;
  onRename: (name: string) => Promise<boolean>;
  onDelete: () => Promise<unknown>;
}

/** How the drag and drop library knows a list, apart from the cards. */
export const listDrag = {
  type: 'LIST',
  idOf: (listId: number) => `list-${listId}`,
  listIdOf: (draggableId: string) => Number(draggableId.slice('list-'.length)),
};

/** One list of a board, with its cards. It is dragged by its name. */
export function BoardList({ list, index, members, today, onOpenCard, onAddCard, onRename, onDelete }: Props) {
  const count = list.cards.length;
  return (
    <Draggable draggableId={listDrag.idOf(list.id)} index={index}>
      {(slot) => (
        <div ref={slot.innerRef} {...slot.draggableProps} className={styles.listSlot}>
          <section className={styles.list} aria-label={list.name}>
            <NameBar
              name={list.name}
              field={`Name of list ${list.name}`}
              subject={`list ${list.name}`}
              warning={
                count === 0
                  ? 'The list has no cards.'
                  : `The list and its ${count} ${count === 1 ? 'card' : 'cards'} will be deleted for good.`
              }
              onRename={onRename}
              onDelete={onDelete}
            >
              <div {...slot.dragHandleProps} className={styles.listName}>
                <h2>{list.name}</h2>
              </div>
            </NameBar>
            <Droppable droppableId={String(list.id)}>
              {(droppable, { isDraggingOver }) => (
                <ul
                  ref={droppable.innerRef}
                  {...droppable.droppableProps}
                  className={isDraggingOver ? `${styles.cards} ${styles.over}` : styles.cards}
                >
                  {list.cards.map((card, index) => (
                    <Draggable key={card.id} draggableId={String(card.id)} index={index}>
                      {(draggable, { isDragging }) => (
                        <li ref={draggable.innerRef} {...draggable.draggableProps} className={styles.item}>
                          <div
                            {...draggable.dragHandleProps}
                            className={isDragging ? `${styles.card} ${styles.dragging}` : styles.card}
                            // The library stops the click that ends a drag, and uses Space, not Enter.
                            onClick={() => onOpenCard(card.id)}
                            onKeyDown={(event) => {
                              if (event.key !== 'Enter' || isDragging) return;
                              // Or the press would go on to the field that takes the focus.
                              event.preventDefault();
                              onOpenCard(card.id);
                            }}
                          >
                            <CardFace
                              card={card}
                              assignee={members.find((member) => member.id === card.assigneeId)}
                              today={today}
                            />
                          </div>
                        </li>
                      )}
                    </Draggable>
                  ))}
                  {droppable.placeholder}
                </ul>
              )}
            </Droppable>
            <AddForm label="Card title" button="Add card" maxLength={MAX_LENGTH.title} onAdd={onAddCard} />
          </section>
        </div>
      )}
    </Draggable>
  );
}
