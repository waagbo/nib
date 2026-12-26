import { api } from "../api.js";
import { holdUnsaved } from "../unsaved.js";
import type { Move } from "./moves.js";

/**
 * The card moves that are not yet saved. They live outside the screens, so that
 * a failure is still reported to a user who has left the board meanwhile.
 */
export interface Moves {
  /** Shown, but not yet saved. */
  pending: Move[];
  error: string;
}

const none: Moves = { pending: [], error: "" };
const boards = new Map<number, Moves>();
const listeners = new Set<() => void>();
/** The screen that shows a board now, told when a move has been answered. */
const screens = new Map<number, (saved?: Move) => void>();
let queue = Promise.resolve();

function update(boardId: number, change: (moves: Moves) => Moves) {
  boards.set(boardId, change(movesOf(boardId)));
  listeners.forEach((listener) => listener());
}

holdUnsaved(() => [...boards.values()].some((moves) => moves.pending.length > 0));

export const movesOf = (boardId: number) => boards.get(boardId) ?? none;

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function watch(boardId: number, answered: (saved?: Move) => void) {
  screens.set(boardId, answered);
  return () => void screens.delete(boardId);
}

export function dismissError(boardId: number) {
  update(boardId, (moves) => ({ ...moves, error: "" }));
}

export function sendMove(boardId: number, move: Move, title: string) {
  update(boardId, (moves) => ({ pending: [...moves.pending, move], error: "" }));
  // One at a time, so that the server gets them in the order they were made.
  queue = queue.then(async () => {
    let saved: Move | undefined;
    let error: string | undefined;
    try {
      await api("POST", `/api/cards/${move.cardId}/move`, { listId: move.listId, position: move.position });
      saved = move;
    } catch (failure) {
      error = `Could not move "${title}", so it is back where it was. ${(failure as Error).message}`;
    }
    // In one go, so that the screen never shows the card in its old place.
    screens.get(boardId)?.(saved);
    update(boardId, (moves) => ({
      pending: moves.pending.filter((m) => m !== move),
      error: error ?? moves.error,
    }));
  });
}
