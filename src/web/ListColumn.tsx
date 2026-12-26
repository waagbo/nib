import { useDroppable } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { AddForm } from './AddForm'
import { api, type Board, type List } from './api'
import { CardItem } from './CardItem'
import { Name } from './Name'
import styles from './ListColumn.module.css'
import type { Change } from './useBoard'

type Props = {
  list: List
  index: number
  count: number
  board: Board
  change: Change
  onOpen: (cardId: number) => void
}

export function ListColumn({ list, index, count, board, change, onOpen }: Props) {
  const { setNodeRef } = useDroppable({ id: `list-${list.id}` })

  const url = `/api/lists/${list.id}`
  const update = (body: object) => change(() => api('PATCH', url, body))

  function remove() {
    const cards = list.cards.length
    const contents = cards ? ` and its ${cards} ${cards === 1 ? 'card' : 'cards'}` : ''
    if (confirm(`Delete the list "${list.name}"${contents}? This cannot be undone.`)) {
      change(() => api('DELETE', url))
    }
  }

  return (
    <section ref={setNodeRef} className={styles.list} aria-label={list.name}>
      <header className={styles.head}>
        <Name value={list.name} label="List name" onSave={(name) => update({ name })}>
          {(edit) => (
            <h2>
              <button type="button" className={styles.name} title="Rename" onClick={edit}>
                {list.name}
              </button>
            </h2>
          )}
        </Name>
        <div className={styles.tools}>
          <button
            type="button"
            aria-label={`Move left: ${list.name}`}
            disabled={index === 0}
            onClick={() => update({ position: index - 1 })}
          >
            Move left
          </button>
          <button
            type="button"
            aria-label={`Move right: ${list.name}`}
            disabled={index === count - 1}
            onClick={() => update({ position: index + 1 })}
          >
            Move right
          </button>
          <button type="button" className="danger" aria-label={`Delete list: ${list.name}`} onClick={remove}>
            Delete
          </button>
        </div>
      </header>
      <SortableContext items={list.cards.map((card) => `card-${card.id}`)} strategy={verticalListSortingStrategy}>
        <ol className={styles.cards}>
          {list.cards.map((card) => (
            <CardItem key={card.id} card={card} board={board} onOpen={onOpen} />
          ))}
        </ol>
      </SortableContext>
      <AddForm
        label={`New card in ${list.name}`}
        button="Add card"
        placeholder="New card"
        maxLength={200}
        onAdd={(title) => change(() => api('POST', `/api/lists/${list.id}/cards`, { title }))}
      />
    </section>
  )
}
