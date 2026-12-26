import { defaultCollisionDetection } from '@dnd-kit/collision';
import type { CollisionDetector } from '@dnd-kit/abstract';

/** The room between a card's edge and its list's edge, in pixels. */
const listPadding = 12;

/**
 * A card is a target only while the pointer is over its list. By default a dragged card that
 * merely overlaps a card in the neighbouring list is caught by it, even with the pointer well
 * inside an empty list, which on a phone (where little of the next list shows) kept cards from
 * ever arriving there.
 */
export const cardCollision: CollisionDetector = (input) => {
  const card = input.droppable.shape?.boundingRectangle;
  if (!card) return null;
  const { x } = input.dragOperation.position.current;
  if (x < card.left - listPadding || x > card.right + listPadding) return null;
  return defaultCollisionDetection(input);
};
