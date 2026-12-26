import {
  closestCorners,
  pointerWithin,
  type ClientRect,
  type CollisionDetection,
  type DroppableContainer,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';

// How dnd-kit finds what a lifted card is over. Card and list ids come from
// different tables, so they are told apart by these keys.
export const cardKey = (id: number) => `card-${id}`;
export const listKey = (id: number) => `list-${id}`;

const isCard = ({ id }: { id: string | number }) => String(id).startsWith('card-');

type Rects = Map<string | number, ClientRect>;

/** The list at this distance from the left, and the cards in it. */
function columnAt(x: number, containers: DroppableContainer[], rects: Rects) {
  const within = ({ left, right }: ClientRect) => x >= left && x <= right;
  const column = containers.find((c) => !isCard(c) && rects.has(c.id) && within(rects.get(c.id)!));
  if (!column) return undefined;
  const rect = rects.get(column.id)!;
  const cards = containers.filter((c) => {
    const card = isCard(c) && rects.get(c.id);
    return card && card.left + card.width / 2 >= rect.left && card.left + card.width / 2 <= rect.right;
  });
  return { column, cards };
}

export const collisions: CollisionDetection = (args) => {
  const { pointerCoordinates: pointer, collisionRect, droppableContainers, droppableRects } = args;
  if (!pointer) {
    // Keys: only cards of the list the card is in, or an empty list would
    // always lose to a card next to it.
    const at = columnAt(collisionRect.left + collisionRect.width / 2, droppableContainers, droppableRects);
    if (!at) return closestCorners(args);
    return at.cards.length ? closestCorners({ ...args, droppableContainers: at.cards }) : [{ id: at.column.id }];
  }

  // The card under the pointer wins over the list around it.
  const under = pointerWithin(args);
  if (!under.length) return closestCorners(args);
  const cards = under.filter(isCard);
  if (cards.length) return cards;
  // Between two cards means the lower one, and below the last means last. Above
  // the first, on the name of the list, it is the list.
  const rect = (c: DroppableContainer) => droppableRects.get(c.id)!;
  const inList = columnAt(pointer.x, droppableContainers, droppableRects)?.cards.toSorted((a, b) => rect(a).top - rect(b).top);
  if (!inList?.length || pointer.y < rect(inList[0]).top) return under;
  return [{ id: (inList.find((c) => pointer.y <= rect(c).bottom) ?? inList.at(-1)!).id }];
};

/** Left and right go to the next list. Up and down are dnd-kit's own. */
export const keyboardCoordinates: KeyboardCoordinateGetter = (event, args) => {
  const step = event.code === 'ArrowLeft' ? -1 : event.code === 'ArrowRight' ? 1 : 0;
  if (!step) return sortableKeyboardCoordinates(event, args);
  event.preventDefault();

  const { collisionRect, droppableContainers, droppableRects } = args.context;
  if (!collisionRect) return;
  const containers = droppableContainers.getEnabled();
  const columns = containers
    .filter((c) => !isCard(c) && droppableRects.has(c.id))
    .map((c) => droppableRects.get(c.id)!)
    .sort((a, b) => a.left - b.left);
  const centre = collisionRect.left + collisionRect.width / 2;
  const from = columns.findIndex((column) => centre >= column.left && centre <= column.right);
  const to = columns[from + step];
  if (from < 0 || !to) return;

  // Level with the nearest card there, if there is one.
  const distance = (rect: ClientRect) => Math.abs(rect.top - collisionRect.top);
  const [nearest] = columnAt(to.left + to.width / 2, containers, droppableRects)!
    .cards.map((c) => droppableRects.get(c.id)!)
    .sort((a, b) => distance(a) - distance(b));
  return nearest
    ? { x: nearest.left, y: nearest.top }
    : { x: to.left + collisionRect.left - columns[from].left, y: collisionRect.top };
};
