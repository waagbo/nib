import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  BoardDetails,
  Card,
  CreateCardBody,
  CreateListBody,
  InviteMemberBody,
  List,
  ListWithCards,
  MoveCardBody,
  UpdateCardBody,
  User,
} from '../../shared/api';
import { noSuchUser, notAMember } from '../../shared/api';
import { byName } from '../../shared/members';
import { api, message, RequestError } from '../api';

/**
 * The board on screen and the changes made to it. Changes show at once or as soon as the server
 * answers; when one fails, the board is loaded again so the screen shows what is really there.
 */
export function useBoard(boardId: string) {
  const [board, setBoard] = useState<BoardDetails>();
  const [error, setError] = useState('');
  /** Why the board could not be read. Whatever was on screen before stays there. */
  const [loadError, setLoadError] = useState('');
  /**
   * Every request waits for the ones before it, so the server gets changes in the order they
   * were made, and a reload never reads the board from before a change still to be sent.
   */
  const queue = useRef(Promise.resolve());
  /** Moves already on screen that the server has not answered. */
  const movesWaiting = useRef(0);
  /** The screen may differ from the server, and has to be read again. */
  const stale = useRef(false);

  const enqueue = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const result = queue.current.then(task);
    queue.current = result.then(
      () => {},
      () => {},
    );
    return result;
  }, []);

  /**
   * Shows the board as the server has it. With moves still to be sent, that would take them off
   * the screen, so it is left to the last of them.
   */
  const reload = useCallback(async () => {
    stale.current = true;
    if (movesWaiting.current > 0) return;
    try {
      const fresh = await api<BoardDetails>('GET', `/api/boards/${boardId}`);
      // Moved again while this was on its way.
      if (movesWaiting.current > 0) return;
      stale.current = false;
      setLoadError('');
      setBoard(fresh);
    } catch (failure) {
      if (failure instanceof RequestError && failure.status === 404) {
        setBoard(undefined);
        setLoadError('');
        setError(message(failure));
      } else setLoadError(message(failure));
    }
  }, [boardId]);

  useEffect(() => void enqueue(reload), [enqueue, reload]);

  // A saved card comes back with its assignee, who may have joined since the board was read.
  const unknownAssignee = board?.lists
    .flatMap((list) => list.cards)
    .find(({ assigneeId }) => assigneeId && !board.members.some((member) => member.id === assigneeId))?.assigneeId;
  useEffect(() => {
    if (unknownAssignee) void enqueue(reload);
  }, [unknownAssignee, enqueue, reload]);

  function change<T>(request: () => Promise<T>, apply: (board: BoardDetails, answer: T) => BoardDetails) {
    return enqueue(async () => {
      try {
        const answer = await request();
        setBoard((current) => current && apply(current, answer));
      } catch (failure) {
        // Something or someone has gone meanwhile: show the board as it is now.
        const gone =
          failure instanceof RequestError &&
          ((failure.status === 404 && failure.message !== noSuchUser) || failure.message === notAMember);
        if (gone) await reload();
        throw failure;
      }
    });
  }

  return {
    board,
    error,
    loadError,
    retry: () => void enqueue(reload),

    addList: (name: string) =>
      change(
        () => api<List>('POST', `/api/boards/${boardId}/lists`, { name } satisfies CreateListBody),
        (current, list) => ({ ...current, lists: [...current.lists, { ...list, cards: [] }] }),
      ),

    addCard: (listId: string, title: string) =>
      change(
        () => api<Card>('POST', `/api/lists/${listId}/cards`, { title } satisfies CreateCardBody),
        (current, card) => mapCards(current, (cards, list) => (list.id === listId ? [...cards, card] : cards)),
      ),

    editCard: (cardId: string, changes: UpdateCardBody) =>
      change(
        () => api<Card>('PATCH', `/api/cards/${cardId}`, changes),
        (current, card) => withEdited(current, card),
      ),

    deleteCard: (cardId: string) =>
      change(
        () => api<void>('DELETE', `/api/cards/${cardId}`),
        (current) => withoutCard(current, cardId),
      ),

    invite: (email: string) =>
      change(
        () => api<User>('POST', `/api/boards/${boardId}/members`, { email } satisfies InviteMemberBody),
        (current, user) => ({
          ...current,
          members: [...current.members, user].sort(byName),
        }),
      ),

    removeMember: (userId: string) =>
      change(
        () => api<void>('DELETE', `/api/boards/${boardId}/members/${userId}`),
        (current) => withoutMember(current, userId),
      ),

    /** Shows the card in its new place at once, then tells the server. */
    moveCard(cardId: string, listId: string, position: number) {
      setError('');
      setBoard((current) => current && withCardAt(current, cardId, listId, position));
      movesWaiting.current++;
      void enqueue(async () => {
        try {
          await api('POST', `/api/cards/${cardId}/move`, { listId, position } satisfies MoveCardBody);
        } catch (failure) {
          setError(`The card was not moved: ${message(failure)}`);
          stale.current = true;
        }
        movesWaiting.current--;
        if (stale.current) await reload();
      });
    },
  };
}

/** The board with each list's cards replaced by what `map` makes of them. */
function mapCards(board: BoardDetails, map: (cards: Card[], list: ListWithCards) => Card[]): BoardDetails {
  return { ...board, lists: board.lists.map((list) => ({ ...list, cards: map(list.cards, list) })) };
}

const numbered = (cards: Card[]) => cards.map((card, position) => ({ ...card, position }));

/**
 * Takes over what an edit can change, and leaves the card where it is on screen: a move made since
 * may not have reached the server yet.
 */
function withEdited(board: BoardDetails, { id, title, description, dueDate, assigneeId }: Card): BoardDetails {
  return mapCards(board, (cards) =>
    cards.map((card) => (card.id === id ? { ...card, title, description, dueDate, assigneeId } : card)),
  );
}

function withoutCard(board: BoardDetails, cardId: string): BoardDetails {
  return mapCards(board, (cards) => numbered(cards.filter((card) => card.id !== cardId)));
}

/** Their cards become unassigned, as on the server. */
function withoutMember(board: BoardDetails, userId: string): BoardDetails {
  const unassigned = mapCards(board, (cards) =>
    cards.map((card) => (card.assigneeId === userId ? { ...card, assigneeId: null } : card)),
  );
  return { ...unassigned, members: board.members.filter((member) => member.id !== userId) };
}

function withCardAt(board: BoardDetails, cardId: string, listId: string, position: number): BoardDetails {
  const card = board.lists.flatMap((list) => list.cards).find((c) => c.id === cardId);
  if (!card) return board;
  return mapCards(board, (cards, list) => {
    const others = cards.filter((c) => c.id !== cardId);
    if (list.id === listId) others.splice(position, 0, { ...card, listId });
    return numbered(others);
  });
}
