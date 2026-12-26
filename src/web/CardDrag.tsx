import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragOverEvent,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useState, type ReactNode } from 'react'
import type { Card, ListContents } from '../shared/api'
import { moveCard } from './moveCard'

/** What is being dragged over: a Card, or a List's own space. */
type Target = { type: 'card' | 'list'; listId: number }

const listOf = (lists: ListContents[], cardId: number) =>
  lists.find((list) => list.cards.some((card) => card.id === cardId))!

const targetOf = (over: DragOverEvent['over']) => over?.data.current as Target | undefined

/**
 * The List is the one the pointer is across from, however far down, so that a
 * short or empty List is easy to hit. Within it, the nearest Card, or past the
 * last one the List itself.
 */
const underPointer: CollisionDetection = ({ pointerCoordinates, droppableContainers, droppableRects }) => {
  if (!pointerCoordinates) return []
  const { x, y } = pointerCoordinates
  const placed = droppableContainers.flatMap((container) => {
    const rect = droppableRects.get(container.id)
    return rect ? [{ id: container.id, rect, ...(container.data.current as Target) }] : []
  })
  const lists = placed.filter((target) => target.type === 'list')
  const list = lists.find(({ rect }) => x >= rect.left && x <= rect.right && y >= rect.top)
  if (!list || y > Math.max(...lists.map(({ rect }) => rect.bottom))) return []

  const cards = placed.filter((target) => target.type === 'card' && target.listId === list.listId)
  if (!cards.length || y > Math.max(...cards.map(({ rect }) => rect.bottom))) return [{ id: list.id }]
  const distance = ({ rect }: (typeof cards)[number]) => Math.abs(y - (rect.top + rect.height / 2))
  return [{ id: cards.reduce((best, card) => (distance(card) < distance(best) ? card : best)).id }]
}

interface Props {
  lists: ListContents[]
  /** Shows a Card as it looks while it is carried. */
  preview: (card: Card) => ReactNode
  onMove: (card: Card, listId: number, position: number) => void
  /** Draws the Lists as they stand in the middle of a drag. */
  children: (lists: ListContents[]) => ReactNode
}

/** Lets Cards be dragged within and between the Lists drawn inside it. */
export function CardDrag({ lists, preview, onMove, children }: Props) {
  // The Lists as they look during a drag, while a Card is over another List than its own.
  const [drag, setDrag] = useState<{ cardId: number; lists: ListContents[] }>()
  const sensors = useSensors(
    // A little movement, so that a click still opens the Card.
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // Press and hold, so that an ordinary swipe still scrolls.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  )
  const shown = drag?.lists ?? lists
  const carried = drag && listOf(drag.lists, drag.cardId).cards.find((card) => card.id === drag.cardId)

  /** Keeps what is shown true to where the Card would go if let go now. */
  function dragOver({ active, over }: DragOverEvent) {
    const target = targetOf(over)
    if (!drag || !over || !target) return
    // Within its own List, dnd-kit shows the place among the Cards, but not past the last one.
    if (listOf(drag.lists, drag.cardId).id === target.listId && target.type === 'card') return
    const { cards } = drag.lists.find((list) => list.id === target.listId)!
    let position = cards.length
    if (target.type === 'card') {
      const dragged = active.rect.current.translated
      const below = dragged && dragged.top + dragged.height / 2 > over.rect.top + over.rect.height / 2
      position = cards.findIndex((card) => card.id === over.id) + (below ? 1 : 0)
    }
    setDrag({ ...drag, lists: moveCard(drag.lists, drag.cardId, target.listId, position) })
  }

  function drop({ over }: DragEndEvent) {
    setDrag(undefined)
    if (!drag) return
    const list = listOf(drag.lists, drag.cardId)
    const indexOf = (id: unknown) => list.cards.findIndex((card) => card.id === id)
    // Let go outside the Lists, it goes where it was last shown. A phone's Lists
    // can scroll along under a finger until there is none beneath it.
    let position = indexOf(drag.cardId)
    const target = targetOf(over)
    if (target?.listId === list.id) position = target.type === 'card' ? indexOf(over!.id) : list.cards.length - 1

    const from = listOf(lists, drag.cardId)
    const fromPosition = from.cards.findIndex((card) => card.id === drag.cardId)
    if (from.id !== list.id || fromPosition !== position) onMove(from.cards[fromPosition]!, list.id, position)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={underPointer}
      onDragStart={({ active }) => setDrag({ cardId: Number(active.id), lists })}
      onDragOver={dragOver}
      onDragEnd={drop}
      onDragCancel={() => setDrag(undefined)}
    >
      {children(shown)}
      <DragOverlay dropAnimation={null}>{carried && <div className="carried">{preview(carried)}</div>}</DragOverlay>
    </DndContext>
  )
}

/** A List's whole area, which a Card can be dropped on even when it has none. */
export function DropList({ list, children }: { list: ListContents; children: ReactNode }) {
  const { setNodeRef } = useDroppable({ id: `list-${list.id}`, data: { type: 'list', listId: list.id } })
  return (
    <li ref={setNodeRef} data-list={list.id}>
      <SortableContext items={list.cards.map((card) => card.id)} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </li>
  )
}

interface DragCardProps {
  card: Card
  disabled: boolean
  onOpen: () => void
  children: ReactNode
}

/** A Card in its List: a click opens it, and dragging moves it. */
export function DragCard({ card, disabled, onOpen, children }: DragCardProps) {
  // Not dnd-kit's `attributes`, which promise dragging by keyboard. The keys open the Card, to move it from there.
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({
    id: card.id,
    data: { type: 'card', listId: card.listId },
    disabled: { draggable: disabled },
  })
  return (
    <li
      ref={setNodeRef}
      data-card={card.id}
      className={isDragging ? 'dragging' : undefined}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button type="button" {...listeners} onClick={onOpen}>
        {children}
      </button>
    </li>
  )
}
