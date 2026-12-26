import { DragDropContext, Droppable, type DropResult } from '@hello-pangea/dnd';
import { useState } from 'react';
import { MAX_LENGTH } from '../shared/limits.js';
import type { Board, Card, CardFields, List, User } from '../shared/types.js';
import { AddForm } from './AddForm.js';
import { api } from './api.js';
import { BoardList, listDrag } from './BoardList.js';
import styles from './BoardScreen.module.css';
import {
  moveCard,
  moveList,
  withCard,
  withListName,
  withMember,
  withoutCard,
  withoutList,
  withoutMember,
} from './boardUpdates.js';
import { CardDialog } from './CardDialog.js';
import { Members } from './Members.js';
import { NameBar } from './NameBar.js';
import { navigate } from './navigation.js';
import { useBoard } from './useBoard.js';
import { useToday } from './useToday.js';

/**
 * By touch, a drag near an edge scrolls slower than the library's 28 pixels a frame,
 * which crosses a phone's screen before the finger can be drawn back.
 */
const touchScrolling = matchMedia('(pointer: coarse)').matches ? { maxPixelScroll: 12 } : undefined;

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

  /** Sends a change that takes the board away, and then goes to My boards. */
  async function thenMyBoards(send: () => Promise<void>) {
    const gone = await change(send);
    // Unless they have gone somewhere else meanwhile.
    if (gone && location.pathname === `/boards/${boardId}`) navigate('/');
  }

  const leave = (userId: number) => thenMyBoards(() => deleteMember(userId));

  const deleteBoard = () => thenMyBoards(() => api.delete(`/api/boards/${boardId}`));

  const renameBoard = (name: string) =>
    change(async () => {
      const renamed = await api.patch<Board>(`/api/boards/${boardId}`, { name });
      return (current) => ({ ...current, name: renamed.name });
    });

  const renameList = (listId: number, name: string) =>
    change(async () => {
      const list = await api.patch<List>(`/api/lists/${listId}`, { name });
      return (current) => withListName(current, list);
    });

  const deleteList = (listId: number) =>
    change(async () => {
      await api.delete(`/api/lists/${listId}`);
      return (current) => withoutList(current, listId);
    });

  function drop({ type, draggableId, source, destination }: DropResult) {
    if (!destination) return;
    if (destination.droppableId === source.droppableId && destination.index === source.index) return;
    if (type === listDrag.type) {
      const listId = listDrag.listIdOf(draggableId);
      void change(
        async () => {
          await api.patch(`/api/lists/${listId}`, { position: destination.index });
        },
        (current) => moveList(current, listId, destination.index),
      );
      return;
    }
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
          {me.id === board.ownerId ? (
            <NameBar
              name={board.name}
              field="Board name"
              subject="board"
              warning={`“${board.name}” will be deleted for everyone, with all its lists and cards.`}
              onRename={renameBoard}
              onDelete={deleteBoard}
            >
              <h1 className={styles.title}>{board.name}</h1>
            </NameBar>
          ) : (
            <h1 className={styles.title}>{board.name}</h1>
          )}
          <Members board={board} me={me} onInvite={invite} onRemove={remove} onLeave={() => leave(me.id)} />
          <DragDropContext onDragEnd={drop} autoScrollerOptions={touchScrolling}>
            <div className={styles.lists}>
              <Droppable droppableId="lists" type={listDrag.type} direction="horizontal">
                {(droppable) => (
                  <div ref={droppable.innerRef} {...droppable.droppableProps} className={styles.listRow}>
                    {board.lists.map((list, index) => (
                      <BoardList
                        key={list.id}
                        list={list}
                        index={index}
                        members={board.members}
                        today={today}
                        onOpenCard={setOpenCardId}
                        onAddCard={(title) => addCard(list.id, title)}
                        onRename={(name) => renameList(list.id, name)}
                        onDelete={() => deleteList(list.id)}
                      />
                    ))}
                    {droppable.placeholder}
                  </div>
                )}
              </Droppable>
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
