import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Board,
  BoardDetails,
  Card,
  CreateCardBody,
  CreateListBody,
  InviteMemberBody,
  List,
  ListWithCards,
  MoveCardBody,
  UpdateBoardBody,
  UpdateCardBody,
  UpdateListBody,
  User,
} from '../../shared/api';
import { listNotFound, noSuchUser, notAMember } from '../../shared/api';
import { byName } from '../../shared/members';
import { api, message, RequestError } from '../api';

/** A name typed into a rename form that was taken off the screen before it was saved. */
export interface UnsavedName {
  of: 'board' | 'list';
  name: string;
}

interface Change {
  /**
   * The list acted on, and what to say when it turns out to have been deleted. It goes from the
   * screen, so this is said by the board.
   */
  list?: { id: string; lost: string };
  /** How to start the board's alert when the change fails; left out when the screen says so itself. */
  failed?: string;
  /**
   * Whether a board shows the change as made. Given for changes that are read back when their
   * answer is lost.
   */
  happened?: (board: BoardDetails) => boolean;
}

/**
 * The board on screen and the changes made to it. Changes show at once or as soon as the server
 * answers; when one fails, the board is loaded again so the screen shows what is really there.
 */
export function useBoard(boardId: string) {
  const [board, setBoard] = useState<BoardDetails>();
  const [error, setError] = useState('');
  const [unsavedNames, setUnsavedNames] = useState<UnsavedName[]>([]);
  /** Counts the alerts raised, so that a change clears only those from before it was made. */
  const raised = useRef(0);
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

  const raise = useCallback((text: string) => {
    raised.current++;
    setError(text);
  }, []);

  function clearAlerts() {
    setError('');
    setUnsavedNames([]);
  }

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
   * the screen, so it is left to the last of them. Answers with what it read, or `gone`
   * if the board turned out to be.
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
      return fresh;
    } catch (failure) {
      if (failure instanceof RequestError && failure.status === 404) {
        setBoard(undefined);
        setLoadError('');
        raise(message(failure));
        return 'gone';
      } else setLoadError(message(failure));
    }
  }, [boardId, raise]);

  useEffect(() => void enqueue(reload), [enqueue, reload]);

  // A saved card comes back with its assignee, who may have joined since the board was read.
  const unknownAssignee = board?.lists
    .flatMap((list) => list.cards)
    .find(({ assigneeId }) => assigneeId && !board.members.some((member) => member.id === assigneeId))?.assigneeId;
  useEffect(() => {
    if (unknownAssignee) void enqueue(reload);
  }, [unknownAssignee, enqueue, reload]);

  function change<T>(
    request: () => Promise<T>,
    apply: (board: BoardDetails, answer: T) => BoardDetails,
    { list, failed, happened }: Change = {},
  ) {
    const before = raised.current;
    return enqueue(async () => {
      try {
        const answer = await request();
        setBoard((current) => current && apply(current, answer));
        if (raised.current === before) clearAlerts();
      } catch (failure) {
        const status = failure instanceof RequestError ? failure.status : 0;
        // Something or someone has gone meanwhile: show the board as it is now.
        const gone =
          failure instanceof RequestError &&
          ((status === 404 && failure.message !== noSuchUser) || failure.message === notAMember);
        // No answer, or a server error: the change may have been made all the same.
        const unsure = happened !== undefined && (status === 0 || status >= 500);
        const fresh = gone || unsure ? await reload() : undefined;
        if (fresh !== 'gone') {
          if (unsure && fresh && happened(fresh)) return;
          const listGone = !fresh?.lists.some((other) => other.id === list?.id);
          if (list && listGone && message(failure) === listNotFound) raise(list.lost);
          else if (failed) raise(`${failed}: ${message(failure)}`);
        }
        throw failure;
      }
    });
  }

  return {
    board,
    error,
    unsavedNames,
    nameUnsaved: (unsaved: UnsavedName) => {
      raised.current++;
      setUnsavedNames((current) => [...current, unsaved]);
    },
    loadError,
    retry: () => void enqueue(reload),

    renameBoard: (name: string) =>
      change(
        () => api<Board>('PATCH', `/api/boards/${boardId}`, { name } satisfies UpdateBoardBody),
        (current, renamed) => ({ ...current, name: renamed.name }),
      ),

    deleteBoard: () =>
      change(
        () => api<void>('DELETE', `/api/boards/${boardId}`),
        (current) => current,
        { failed: 'The board was not deleted' },
      ),

    renameList: (listId: string, name: string) =>
      change(
        () => api<List>('PATCH', `/api/lists/${listId}`, { name } satisfies UpdateListBody),
        (current, list) => ({
          ...current,
          lists: current.lists.map((other) => (other.id === listId ? { ...other, name: list.name } : other)),
        }),
        // The rename form reports the name typed, so nothing more is said here.
        { list: { id: listId, lost: '' } },
      ),

    moveList: (listId: string, position: number) =>
      change(
        () => api<List>('PATCH', `/api/lists/${listId}`, { position } satisfies UpdateListBody),
        (current, list) => withListAt(current, listId, list.position),
        {
          list: { id: listId, lost: 'The list was not moved, because it has been deleted.' },
          failed: 'The list was not moved',
          happened: (fresh) => fresh.lists[Math.min(position, fresh.lists.length - 1)]?.id === listId,
        },
      ),

    deleteList: (listId: string) =>
      change(
        () => api<void>('DELETE', `/api/lists/${listId}`),
        (current) => ({ ...current, lists: numbered(current.lists.filter((list) => list.id !== listId)) }),
        {
          list: { id: listId, lost: 'That list had already been deleted.' },
          failed: 'The list was not deleted',
          happened: (fresh) => !fresh.lists.some((list) => list.id === listId),
        },
      ),

    addList: (name: string) =>
      change(
        () => api<List>('POST', `/api/boards/${boardId}/lists`, { name } satisfies CreateListBody),
        (current, list) => ({ ...current, lists: [...current.lists, { ...list, cards: [] }] }),
      ),

    addCard: (listId: string, title: string) =>
      change(
        () => api<Card>('POST', `/api/lists/${listId}/cards`, { title } satisfies CreateCardBody),
        (current, card) => mapCards(current, (cards, list) => (list.id === listId ? [...cards, card] : cards)),
        { list: { id: listId, lost: `The card was not added, because its list has been deleted. Its title was: ${title}` } },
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
      clearAlerts();
      setBoard((current) => current && withCardAt(current, cardId, listId, position));
      movesWaiting.current++;
      void enqueue(async () => {
        try {
          await api('POST', `/api/cards/${cardId}/move`, { listId, position } satisfies MoveCardBody);
        } catch (failure) {
          raise(`The card was not moved: ${message(failure)}`);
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

const numbered = <T extends { position: number }>(items: T[]) => items.map((item, position) => ({ ...item, position }));

function withListAt(board: BoardDetails, listId: string, position: number): BoardDetails {
  const list = board.lists.find((other) => other.id === listId);
  if (!list) return board;
  const others = board.lists.filter((other) => other !== list);
  others.splice(position, 0, list);
  return { ...board, lists: numbered(others) };
}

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
