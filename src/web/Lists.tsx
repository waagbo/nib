import {
  closestCorners,
  DndContext,
  type DragEndEvent,
  type DragOverEvent,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { type ReactNode, useState } from 'react'
import { api, type Board, type Card, type List } from './api'
import { CardFace } from './CardItem'
import { ListColumn } from './ListColumn'
import styles from './Lists.module.css'
import type { Change } from './useBoard'

/** Droppable ids are "card-5" and "list-3". */
const numberOf = (id: string | number) => Number(String(id).split('-')[1])

const listOf = (lists: List[], id: string | number) =>
  String(id).startsWith('list-')
    ? lists.find((list) => list.id === numberOf(id))
    : lists.find((list) => list.cards.some((card) => card.id === numberOf(id)))

/** The lists with the card taken out of where it is and put into a list at an index. */
function moved(lists: List[], card: Card, listId: number, index: number) {
  return lists.map((list) => {
    const cards = list.cards.filter((other) => other.id !== card.id)
    if (list.id === listId) cards.splice(index, 0, { ...card, listId })
    return { ...list, cards }
  })
}

type Props = { board: Board; change: Change; onOpen: (cardId: number) => void; children: ReactNode }

export function Lists({ board, change, onOpen, children }: Props) {
  // While a card is held, the lists as they would be if it were let go.
  const [drag, setDrag] = useState<{ card: Card; lists: List[] }>()
  const lists = drag?.lists ?? board.lists

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Press and hold lifts a card, so a swipe still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // Enter opens a card, so only Space lifts it.
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] },
    }),
  )

  function over({ active, over }: DragOverEvent) {
    if (!drag || !over) return
    const from = listOf(drag.lists, active.id)
    const to = listOf(drag.lists, over.id)
    if (!from || !to || from.id === to.id) return
    const at = to.cards.findIndex((card) => card.id === numberOf(over.id))
    const below = active.rect.current.translated && active.rect.current.translated.top > over.rect.top
    const index = at < 0 ? to.cards.length : at + (below ? 1 : 0)
    setDrag({ ...drag, lists: moved(drag.lists, drag.card, to.id, index) })
  }

  function end({ active, over }: DragEndEvent) {
    setDrag(undefined)
    if (!drag || !over) return
    const list = listOf(drag.lists, active.id)!
    const index = list.cards.findIndex((card) => card.id === drag.card.id)
    const overIndex = list.cards.findIndex((card) => card.id === numberOf(over.id))
    const position = String(over.id).startsWith('card-') && overIndex >= 0 ? overIndex : index
    const result = arrayMove(list.cards, index, position)
    const start = board.lists.find((other) => other.id === drag.card.listId)
    if (list.id === start?.id && start.cards.findIndex((card) => card.id === drag.card.id) === position) return

    change(
      () => api('POST', `/api/cards/${drag.card.id}/move`, { listId: list.id, position }),
      (current) => ({
        ...current,
        lists: moved(current.lists, drag.card, list.id, result.findIndex((card) => card.id === drag.card.id)),
      }),
    )
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={({ active }) => {
        const card = board.lists.flatMap((list) => list.cards).find((card) => card.id === numberOf(active.id))!
        setDrag({ card, lists: board.lists })
      }}
      onDragOver={over}
      onDragEnd={end}
      onDragCancel={() => setDrag(undefined)}
      // At the edge of the screen, slowly enough to stop at the list you want: at most `acceleration`
      // pixels every `interval` milliseconds, which is about one list a second.
      autoScroll={{ acceleration: 5, interval: 16, threshold: { x: 0.15, y: 0.15 } }}
    >
      <div className={styles.lists} data-lists>
        {lists.map((list, index) => (
          <ListColumn key={list.id} list={list} index={index} count={lists.length} board={board} change={change} onOpen={onOpen} />
        ))}
        {children}
      </div>
      <DragOverlay>{drag && <CardFace card={drag.card} board={board} lifted />}</DragOverlay>
    </DndContext>
  )
}
