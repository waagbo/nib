/** The lists of a board side by side, with drag and drop of their cards. */
import { CollisionPriority } from '@dnd-kit/abstract';
import { move } from '@dnd-kit/helpers';
import { DragDropProvider, useDroppable } from '@dnd-kit/react';
import { useSortable } from '@dnd-kit/react/sortable';
import {
  AutoScroller,
  KeyboardSensor,
  PointerActivationConstraints,
  PointerSensor,
  StyleInjector,
} from '@dnd-kit/dom';
import { useLayoutEffect, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import type { Card, ListWithCards, User } from '../shared/types.js';
import { AddForm } from './components.js';
import { formatDay, useToday } from './days.js';
import type { Move } from './moveCard.js';

/** The ids of the cards of each list, in order. */
type Order = Record<string, number[]>;

const listKey = (listId: number) => `list-${listId}`;
const orderOf = (lists: ListWithCards[]): Order =>
  Object.fromEntries(lists.map((list) => [listKey(list.id), list.cards.map((card) => card.id)]));

// Drag and drop adds a `<style>` element, which the Content Security Policy lets in only with this nonce.
const nonce = document.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]')?.content;
// How far one step of scrolling goes, with a card at the very edge. The default, 25, runs through every
// list of a narrow screen before a finger can stop.
const SCROLL_STEP = 8;
const PLUGINS: ComponentProps<typeof DragDropProvider>['plugins'] = (defaults) => [
  ...defaults,
  StyleInjector.configure({ nonce }),
  AutoScroller.configure({ acceleration: SCROLL_STEP }),
];

// A press that does not move is a click, which opens the card. Enter opens it too, so only Space picks it up.
const SENSORS = [
  PointerSensor.configure({
    activationConstraints: (event) =>
      event.pointerType === 'mouse'
        ? [new PointerActivationConstraints.Distance({ value: 5 })]
        : [new PointerActivationConstraints.Delay({ value: 250, tolerance: 5 })],
  }),
  KeyboardSensor.configure({
    keyboardCodes: {
      start: ['Space'],
      cancel: ['Escape'],
      end: ['Space', 'Enter', 'Tab'],
      up: ['ArrowUp'],
      down: ['ArrowDown'],
      left: ['ArrowLeft'],
      right: ['ArrowRight'],
    },
  }),
];

interface Props {
  lists: ListWithCards[];
  /** True while a move is being saved: the next one waits. */
  saving: boolean;
  onMove: (move: Move) => void;
  /** To name the assignees. */
  members: User[];
  onOpen: (card: Card) => void;
  onAddCard: (list: ListWithCards, title: string) => Promise<void>;
  /** True while a list is being moved or deleted: the next change of a list waits. */
  changingList: boolean;
  onRenameList: (list: ListWithCards) => void;
  onMoveList: (list: ListWithCards, position: number) => void;
  /** False when nothing is deleted, because the user says no. */
  onDeleteList: (list: ListWithCards) => boolean;
  children: ReactNode;
}

export function Lists(props: Props) {
  const { lists, members, saving, onMove, onOpen, onAddCard, children } = props;
  // The order under the pointer, while a card is being dragged.
  const [dragged, setDragged] = useState<Order>();
  const latest = useRef<Order>({});
  const order = dragged ?? orderOf(lists);
  const today = useToday();
  const cards = new Map(lists.flatMap((list) => list.cards).map((card) => [card.id, card]));
  const area = useKeptFocus(lists.length, props.changingList);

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
      plugins={PLUGINS}
      sensors={SENSORS}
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
      <div className="lists" ref={area.ref}>
        {lists.map((list) => (
          <ListSection
            key={list.id}
            list={list}
            count={lists.length}
            changing={props.changingList}
            onRename={() => props.onRenameList(list)}
            onMove={(button, position) => {
              area.keep(button, list.position);
              props.onMoveList(list, position);
            }}
            onDelete={(button) => {
              if (props.onDeleteList(list)) area.keep(button, list.position);
            }}
            onAddCard={(title) => onAddCard(list, title)}
          >
            {order[listKey(list.id)]?.map((id, index) => {
              const card = cards.get(id);
              return (
                card && (
                  <CardItem
                    key={id}
                    card={card}
                    assignee={members.find((member) => member.id === card.assigneeId)?.name}
                    today={today}
                    listId={list.id}
                    index={index}
                    disabled={saving}
                    onOpen={() => onOpen(card)}
                  />
                )
              );
            })}
          </ListSection>
        ))}
        {children}
      </div>
    </DragDropProvider>
  );
}

/**
 * A change of the lists moves or removes the button that was pressed, and the focus would fall to the page.
 * This gives it back to the button, or to a neighbour of a list that is gone.
 */
function useKeptFocus(count: number, changing: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const pressed = useRef<{ button: HTMLElement; position: number }>(undefined);
  useLayoutEffect(() => {
    const from = pressed.current;
    if (!from) return;
    // Not when the user has gone on to something else.
    if (document.activeElement === document.body) {
      const neighbours = ref.current!.querySelectorAll<HTMLElement>('[data-rename]');
      const neighbour = neighbours[Math.min(from.position, count - 1)];
      const next = from.button.isConnected ? from.button : (neighbour ?? ref.current!.querySelector<HTMLElement>('.new-list input'));
      next?.focus();
    }
    if (!changing) pressed.current = undefined;
  });
  const keep = (button: HTMLElement, position: number) => {
    pressed.current = { button, position };
  };
  return { ref, keep };
}

interface ListProps {
  list: ListWithCards;
  /** How many lists the board has. */
  count: number;
  changing: boolean;
  onRename: () => void;
  onMove: (button: HTMLElement, position: number) => void;
  onDelete: (button: HTMLElement) => void;
  onAddCard: (title: string) => Promise<void>;
  children: ReactNode;
}

function ListSection(props: ListProps) {
  const { list, changing } = props;
  // Such a button is only marked as disabled: `disabled` would take the keyboard focus away.
  const tool = (off: boolean, act: (button: HTMLElement) => void) => ({
    'aria-disabled': off,
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (!off) act(event.currentTarget);
    },
  });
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
      <div className="list-actions">
        <button type="button" data-rename aria-label={`Rename list ${list.name}`} onClick={props.onRename}>
          Rename
        </button>
        <button
          type="button"
          aria-label={`Move list ${list.name} left`}
          {...tool(changing || list.position === 0, (button) => props.onMove(button, list.position - 1))}
        >
          ←
        </button>
        <button
          type="button"
          aria-label={`Move list ${list.name} right`}
          {...tool(changing || list.position === props.count - 1, (button) => props.onMove(button, list.position + 1))}
        >
          →
        </button>
        <button
          type="button"
          className="delete"
          aria-label={`Delete list ${list.name}`}
          {...tool(changing, props.onDelete)}
        >
          Delete
        </button>
      </div>
      {empty && <p className="empty">No cards</p>}
      <ul>{props.children}</ul>
      <AddForm label="New card" button="Add card" onAdd={props.onAddCard} />
    </section>
  );
}

interface CardProps {
  card: Card;
  assignee: string | undefined;
  today: string;
  listId: number;
  index: number;
  disabled: boolean;
  onOpen: () => void;
}

function CardItem({ card, assignee, today, listId, index, disabled, onOpen }: CardProps) {
  // The handle carries the button role for keyboard dragging, so that the item stays a list item.
  const { ref, handleRef, isDragSource } = useSortable({
    id: card.id,
    index,
    group: listKey(listId),
    type: 'card',
    accept: 'card',
    disabled,
  });
  const overdue = card.dueDate !== null && card.dueDate < today;
  return (
    <li ref={ref} className={isDragSource ? 'card dragging' : 'card'}>
      <div
        ref={handleRef}
        className="handle"
        role="button"
        tabIndex={0}
        // A drag ends with a click too, which it marks as handled.
        onClick={(event) => !event.defaultPrevented && onOpen()}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || isDragSource) return;
          // Or the same key press reaches the dialog that opens.
          event.preventDefault();
          onOpen();
        }}
      >
        <div>{card.title}</div>
        {(card.dueDate || assignee) && (
          <div className="meta">
            {card.dueDate && (
              <span className={overdue ? 'due overdue' : 'due'}>
                {overdue && 'Overdue: '}
                {formatDay(card.dueDate)}
              </span>
            )}
            {assignee && <span className="assignee">{assignee}</span>}
          </div>
        )}
      </div>
    </li>
  );
}
