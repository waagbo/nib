import type { ListContents } from '../shared/api'

/** The Lists with the Card at `position` in the List, or at the end if that is past it, as the server does it. */
export function moveCard(lists: ListContents[], cardId: number, listId: number, position: number): ListContents[] {
  const card = lists.flatMap((list) => list.cards).find((card) => card.id === cardId)
  if (!card || !lists.some((list) => list.id === listId)) return lists
  return lists.map((list) => {
    const cards = list.cards.filter((other) => other !== card)
    if (list.id === listId) cards.splice(position, 0, { ...card, listId })
    else if (cards.length === list.cards.length) return list
    return { ...list, cards: cards.map((other, index) => ({ ...other, position: index })) }
  })
}
