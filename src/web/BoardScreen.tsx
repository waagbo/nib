import { DragDropContext, Draggable, Droppable, type DropResult } from '@hello-pangea/dnd';
import { useState } from 'react';
import { MAX_LENGTH } from '../shared/limits.js';
import type { BoardContents, Card, CardFields, List, User } from '../shared/types.js';
import { AddForm } from './AddForm.js';
import { api } from './api.js';
import styles from './BoardScreen.module.css';
import { CardDialog } from './CardDialog.js';
import { CardFace } from './CardFace.js';
import { Members } from './Members.js';
import { navigate } from './navigation.js';
import { useBoard } from './useBoard.js';
import { useToday } from './useToday.js';

/** The board with the card taken from its list and put at `position` in another, or the same. */
function moveCard(board: BoardContents, cardId: number, listId: number, position: number): BoardContents {
  const card = board.lists.flatMap((list) => list.cards).find((c) => c.id === cardId);
  if (!card) return board;
  return {
    ...board,
    lists: board.lists.map((list) => {
      const cards = list.cards.filter((c) => c.id !== cardId);
      if (list.id === listId) cards.splice(position, 0, { ...card, listId });
      return { ...list, cards };
    }),
  };
}

/** The board with the card's fields replaced. Where it sits is left as it is. */
function withCard(board: BoardContents, { listId, position, ...fields }: Card): BoardContents {
  return {
    ...board,
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.map((card) => (card.id === fields.id ? { ...card, ...fields } : card)),
    })),
  };
}

/** The board without the card, the others in its list numbered from 0 again. */
function withoutCard(board: BoardContents, cardId: number): BoardContents {
  return {
    ...board,
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.filter((card) => card.id !== cardId).map((card, position) => ({ ...card, position })),
    })),
  };
}

/** The board with the user as a member, listed once even if this copy still had them. */
function withMember(board: BoardContents, user: User): BoardContents {
  const listed = board.members.some((member) => member.id === user.id);
  return {
    ...board,
    members: listed ? board.members.map((member) => (member.id === user.id ? user : member)) : [...board.members, user],
  };
}

/** The board without the member, whose cards are no longer assigned. */
function withoutMember(board: BoardContents, userId: number): BoardContents {
  return {
    ...board,
    members: board.members.filter((member) => member.id !== userId),
    lists: board.lists.map((list) => ({
      ...list,
      cards: list.cards.map((card) => (card.assigneeId === userId ? { ...card, assigneeId: null } : card)),
    })),
  };
}

export function BoardScreen({ boardId, onSignedOut }: { boardId: number; onSignedOut: () => void }) {
  const { board, me, missing, error, loadFailed, change, retry } = useBoard(boardId, onSignedOut);
  const [openCardId, setOpenCardId] = useState<number>();
  const today = useToday();

  if (missing) return <p className={styles.message}>This board does not exist, or you are not a member of it.</p>;

  const addList = (name: string) =>
    change(async () => {
      const list = await api.post<List>(`/api/boards/${boardId}/lists`, { name });
      return (current) => ({ ...current, lists: [...current.lists, { ...list, cards: [] }] });
    });

  const addCard = (listId: number, title: string) =>
    change(async () => {
      const card = await api.post<Card>(`/api/lists/${listId}/cards`, { title });
      return (current) => ({
        ...current,
        lists: current.lists.map((list) => (list.id === listId ? { ...list, cards: [...list.cards, card] } : list)),
      });
    });

  const saveCard = (cardId: number, changes: Partial<CardFields>) =>
    change(async () => {
      const card = await api.patch<Card>(`/api/cards/${cardId}`, changes);
      return (current) => withCard(current, card);
    });

  const deleteCard = (cardId: number) =>
    change(async () => {
      await api.delete(`/api/cards/${cardId}`);
      return (current) => withoutCard(current, cardId);
    });

  const invite = (email: string) =>
    change(async () => {
      const user = await api.post<User>(`/api/boards/${boardId}/members`, { email });
      return (current) => withMember(current, user);
    });

  const deleteMember = (userId: number) => api.delete(`/api/boards/${boardId}/members/${userId}`);

  const remove = (userId: number) =>
    change(async () => {
      await deleteMember(userId);
      return (current) => withoutMember(current, userId);
    });

  async function leave(userId: number) {
    const left = await change(async () => {
      await deleteMember(userId);
    });
    // Unless they have gone somewhere else meanwhile.
    if (left && location.pathname === `/boards/${boardId}`) navigate('/');
  }

  function drop({ draggableId, source, destination }: DropResult) {
    if (!destination) return;
    if (destination.droppableId === source.droppableId && destination.index === source.index) return;
    const cardId = Number(draggableId);
    const listId = Number(destination.droppableId);
    void change(
      async () => {
        await api.post(`/api/cards/${cardId}/move`, { listId, position: destination.index });
      },
      (current) => moveCard(current, cardId, listId, destination.index),
    );
  }

  // Gone from the board, the dialog goes too.
  const openCard = board?.lists.flatMap((list) => list.cards).find((card) => card.id === openCardId);

  return (
    <main className={styles.screen}>
      {(error || loadFailed) && (
        <div role="alert" className={styles.error}>
          {error}
          {loadFailed && (
            <>
              {' '}
              — the board could not be loaded.{board && ' What you see may be out of date.'}{' '}
              <button onClick={retry}>Try again</button>
            </>
          )}
        </div>
      )}
      {board && me && (
        <>
          <h1 className={styles.title}>{board.name}</h1>
          <Members board={board} me={me} onInvite={invite} onRemove={remove} onLeave={() => leave(me.id)} />
          <DragDropContext onDragEnd={drop}>
            <div className={styles.lists}>
              {board.lists.map((list) => (
                <section key={list.id} className={styles.list} aria-labelledby={`list-${list.id}`}>
                  <h2 id={`list-${list.id}`}>{list.name}</h2>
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
                                  onClick={() => setOpenCardId(card.id)}
                                  onKeyDown={(event) => {
                                    if (event.key !== 'Enter' || isDragging) return;
                                    // Or the press would go on to the field that takes the focus.
                                    event.preventDefault();
                                    setOpenCardId(card.id);
                                  }}
                                >
                                  <CardFace
                                    card={card}
                                    assignee={board.members.find((member) => member.id === card.assigneeId)}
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
                  <AddForm label="Card title" button="Add card" maxLength={MAX_LENGTH.title} onAdd={(title) => addCard(list.id, title)} />
                </section>
              ))}
              <div className={styles.newList}>
                <AddForm label="List name" button="Add list" maxLength={MAX_LENGTH.name} onAdd={addList} />
              </div>
            </div>
          </DragDropContext>
          {openCard && (
            <CardDialog
              key={openCard.id}
              card={openCard}
              members={board.members}
              error={error}
              onSave={(changes) => saveCard(openCard.id, changes)}
              onDelete={() => deleteCard(openCard.id)}
              onClose={() => setOpenCardId(undefined)}
            />
          )}
        </>
      )}
    </main>
  );
}
