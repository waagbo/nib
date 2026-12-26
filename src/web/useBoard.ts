import { useEffect, useRef, useState } from 'react';
import type { FullBoard } from '../shared/types';
import { api, ApiError, message } from './api';
import { moveCard, type Lists } from './moveCard';
import { addNotice, leaveFor } from './router';
import { confirmLeave, unsavedTexts } from './unsaved';

const gone = (failure: unknown) => failure instanceof ApiError && failure.status === 404;
const quoted = (texts: string[]) => texts.map((text) => `“${text}”`).join(', ');

/** One board as the server has it, and the ways to change it. */
export function useBoard(boardId: number) {
  const [board, setBoard] = useState<FullBoard>();
  const [error, setError] = useState('');
  const current = useRef<FullBoard>(undefined);
  const latest = useRef(0);
  // The board as the server is last known to have it: without the moves it has not taken.
  const confirmed = useRef<FullBoard>(undefined);
  const moves = useRef({ waiting: 0, queue: Promise.resolve() });
  const left = useRef(false);

  function show(next: FullBoard) {
    // Text typed into a list that is gone would go with it: keep it where the user can see it.
    for (const list of current.current?.lists ?? []) {
      if (next.lists.some((other) => other.id === list.id)) continue;
      const typed = unsavedTexts(`list:${list.id}`);
      if (typed.length) addNotice(`The list “${list.name}” was deleted. You had typed: ${quoted(typed)}`);
    }
    current.current = next;
    setBoard(next);
  }

  /** The board is gone, or the user is no longer a member of it. */
  function lost() {
    if (left.current) return;
    left.current = true;
    const typed = unsavedTexts();
    const name = current.current ? `“${current.current.name}”` : 'that board';
    leaveFor('/', `You no longer have access to ${name}.${typed.length ? ` You had not saved: ${quoted(typed)}` : ''}`);
  }

  /** Reads the board again. Answers false when that did not work. */
  async function reload(): Promise<boolean> {
    if (left.current) return true;
    const mine = ++latest.current;
    try {
      const next = await api<FullBoard>('GET', `/boards/${boardId}`);
      // A later reload, or a move on its way, knows better than this answer.
      if (mine === latest.current && !moves.current.waiting && !left.current) show((confirmed.current = next));
      return true;
    } catch (failure) {
      // The user may have left while the answer was on its way.
      if (left.current) return true;
      if (gone(failure)) lost();
      else setError(message(failure));
      return false;
    }
  }

  /** Makes a change and reads the board again, which also brings in what others did. */
  async function change(action: () => Promise<unknown>) {
    setError('');
    try {
      await action();
    } catch (failure) {
      // Either the board is closed to us, or the list or card we acted on is gone.
      if (gone(failure)) await reload();
      throw failure;
    }
    await reload();
  }

  /** For buttons, which have no place of their own to show an error. */
  const attempt = (action: () => Promise<unknown>) =>
    change(action).catch((failure) => setError(gone(failure) ? 'Someone else deleted that.' : message(failure)));

  /** Deletes or leaves the board, after which there is nothing here to read again. */
  async function quit(request: () => Promise<unknown>) {
    if (!confirmLeave()) return;
    setError('');
    // Its own answers to reads that are under way must not count as lost access.
    left.current = true;
    try {
      await request();
      leaveFor('/');
    } catch (failure) {
      left.current = false;
      if (gone(failure)) await reload();
      setError(message(failure));
    }
  }

  /** Shows the card in its new place at once, and puts it back if the server does not take it. */
  function move(cardId: number, listId: number, position: number) {
    const moved = (board: FullBoard) => ({ ...board, lists: moveCard(board.lists, cardId, listId, position) });
    setError('');
    latest.current++;
    show(moved(current.current!));
    const state = moves.current;
    state.waiting++;
    // One after the other, so that they arrive in the order they were made.
    state.queue = state.queue.then(async () => {
      try {
        await api('POST', `/cards/${cardId}/move`, { listId, position });
        confirmed.current = moved(confirmed.current!);
      } catch (failure) {
        setError(`The card could not be moved. ${message(failure)}`);
      }
      if (--state.waiting > 0) return;
      // Without the board from the server, show what it is known to have.
      if (!(await reload()) && !left.current) show(confirmed.current!);
    });
  }

  useEffect(() => {
    void reload();
    // Once the screen is gone, late answers must not move the user or speak up.
    return () => void (left.current = true);
  }, []);

  const retry = () => (setError(''), void reload());
  return { board, error, retry, change, attempt, quit, move };
}

export type BoardActions = ReturnType<typeof useBoard>;
export type { Lists };
