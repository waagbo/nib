import { api, type ApiError } from "../api.js";
import { createKeyedStore } from "../keyedStore.js";
import { holdUnsaved } from "../unsaved.js";
import type { MoveCardBody } from "../../shared/types.js";
import type { Move } from "./moves.js";

type QueuedMove = Move & { title: string };

/**
 * The card moves that are not yet saved, for each board. They live outside the
 * screens, so that a failure is still reported to a user who has left the board.
 */
export interface Moves {
  /** Shown, but not yet saved. The first one is being sent. */
  pending: QueuedMove[];
  error: string;
}

const boards = createKeyedStore<number, Moves>({ pending: [], error: "" });
/** The screen that shows a board now, told when a move has been answered. */
const screens = new Map<number, (saved?: Move) => void>();
const sending = new Set<number>();

holdUnsaved({
  has: () => boards.values().some((moves) => moves.pending.length > 0),
  drop: boards.clear,
});

export const { subscribe } = boards;
export const movesOf = boards.get;

/**
 * Sends nothing more, because the session these moves were made in is over. The
 * one under way may still have been saved.
 */
export function haltMoves() {
  for (const boardId of boards.keys()) {
    const [first, ...rest] = movesOf(boardId).pending;
    if (!first) continue;
    const failure = { message: "Not logged in", maybeSaved: true };
    boards.update(boardId, { pending: [], error: describe(failure, first, rest) });
  }
}

export function watch(boardId: number, answered: (saved?: Move) => void) {
  screens.set(boardId, answered);
  return () => void screens.delete(boardId);
}

export function dismissError(boardId: number) {
  boards.update(boardId, { error: "" });
}

export function sendMove(boardId: number, move: Move, title: string) {
  boards.update(boardId, { pending: [...movesOf(boardId).pending, { ...move, title }], error: "" });
  if (!sending.has(boardId)) void send(boardId);
}

/** Sends the moves of one board one at a time, in the order they were made. */
async function send(boardId: number) {
  sending.add(boardId);
  let move: QueuedMove | undefined;
  while ((move = movesOf(boardId).pending[0])) {
    const body: MoveCardBody = { listId: move.listId, position: move.position };
    try {
      await api("POST", `/api/cards/${move.cardId}/move`, body);
      // Dropped meanwhile, by a logout: there is nothing left to report to.
      if (movesOf(boardId).pending[0] !== move) continue;
      // In one go, so that the screen never shows the card in its old place.
      screens.get(boardId)?.(move);
      boards.update(boardId, { pending: movesOf(boardId).pending.slice(1) });
    } catch (failure) {
      if (movesOf(boardId).pending[0] !== move) continue;
      // The later moves were placed as if this one had worked, so they go too.
      const error = describe(failure as ApiError, move, movesOf(boardId).pending.slice(1));
      screens.get(boardId)?.();
      boards.update(boardId, { pending: [], error });
    }
  }
  sending.delete(boardId);
}

function describe({ message, maybeSaved }: Pick<ApiError, "message" | "maybeSaved">, failed: QueuedMove, dropped: QueuedMove[]) {
  const first = maybeSaved
    ? `The move of "${failed.title}" may or may not have been saved. ${message}`
    : `Could not move "${failed.title}", so it is back where it was. ${message}`;
  if (dropped.length === 0) return first;
  const titles = [...new Set(dropped.map((move) => `"${move.title}"`))].join(", ");
  // After an unknown outcome, only the reload tells where the cards are.
  return `${first} Also not sent: ${titles}.${maybeSaved ? "" : " Those cards are back too."}`;
}
