import { useEffect, useState, type KeyboardEvent } from 'react';
import { moveCard, type Lists } from './moveCard';

const place = (lists: Lists, cardId: number) => {
  const list = lists.findIndex((list) => list.cards.some((card) => card.id === cardId));
  return { list, listId: lists[list]?.id, position: lists[list]?.cards.findIndex((card) => card.id === cardId) ?? -1 };
};

/** Space picks a card up, the arrows move it, Space puts it down and Esc puts it back. */
export function useKeyboardMove(lists: Lists, move: (cardId: number, listId: number, position: number) => void, open: (cardId: number) => void) {
  const [held, setHeld] = useState<{ cardId: number; lists: Lists; from: ReturnType<typeof place> } | null>(null);
  const [said, say] = useState('');

  useEffect(() => {
    if (!held) return;
    // A card that moves to another list is drawn anew: keep the focus on it.
    document.querySelector<HTMLElement>(`[data-card="${held.cardId}"]`)?.focus();
    const putBack = () => setHeld(null);
    window.addEventListener('pointerdown', putBack);
    return () => window.removeEventListener('pointerdown', putBack);
  }, [held]);

  function onKeyDown(event: KeyboardEvent, cardId: number) {
    if (!held) {
      if (event.key === 'Enter') open(cardId);
      else if (event.key === ' ') {
        setHeld({ cardId, lists, from: place(lists, cardId) });
        say('Card picked up. Move it with the arrow keys, put it down with Space, or press Escape.');
      } else return;
      return event.preventDefault();
    }
    if (event.key === 'Tab') return setHeld(null);
    const at = place(held.lists, held.cardId);
    const step = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[event.key];
    if (step) {
      const list = held.lists[at.list + step[0]!];
      const position = at.position + step[1]!;
      if (list && position >= 0) {
        const next = moveCard(held.lists, held.cardId, list.id, position);
        setHeld({ ...held, lists: next });
        say(`${list.name}, place ${place(next, held.cardId).position + 1}`);
      }
    } else if (event.key === ' ' || event.key === 'Enter') {
      // Against where it was picked up: others may have changed the board since.
      if (held.from.listId !== at.listId || held.from.position !== at.position) move(held.cardId, at.listId!, at.position);
      setHeld(null);
      say('Card put down.');
    } else if (event.key === 'Escape') {
      setHeld(null);
      say('Card put back.');
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-card="${cardId}"]`)?.focus());
    } else return;
    event.preventDefault();
  }

  return { held, said, onKeyDown, drop: () => setHeld(null) };
}
