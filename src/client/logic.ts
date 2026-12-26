import type { ListWithCards } from '../shared/types';

/** Today in the viewer's own time zone, as "YYYY-MM-DD". */
export function today(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** A card due today has not passed yet. */
export const isOverdue = (dueDate: string, todayDate = today()) => dueDate < todayDate;

export function formatDate(date: string, todayDate = today()): string {
  const [year, month, day] = date.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, day).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: date.slice(0, 4) === todayDate.slice(0, 4) ? undefined : 'numeric',
  });
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const picked = words.length > 1 ? [words[0]!, words.at(-1)!] : [words[0]!];
  return picked.map((word) => [...word][0] ?? '').join('').toUpperCase();
}

export function findCard(lists: ListWithCards[], cardId: number) {
  for (const list of lists) {
    const index = list.cards.findIndex((card) => card.id === cardId);
    if (index >= 0) return { list, index, card: list.cards[index]! };
  }
  return undefined;
}

/** The lists with the card moved, as the server will have them after the same move. */
export function moveCard(lists: ListWithCards[], cardId: number, listId: number, position: number): ListWithCards[] {
  const found = findCard(lists, cardId);
  if (!found || !lists.some((list) => list.id === listId)) return lists;
  return lists.map((list) => {
    const cards = list.cards.filter((card) => card.id !== cardId);
    if (list.id === listId) cards.splice(position, 0, { ...found.card, listId });
    return { ...list, cards: cards.map((card, index) => ({ ...card, position: index })) };
  });
}
