import { api, type ApiError } from "../api.js";
import { cardSettled, closeCard, editingOf, scopeOfCard, setBeingDeletedCheck } from "../cardDrafts.js";
import { discard, onSaveFailed, settled, type Scope } from "../drafts.js";
import { createKeyedStore } from "../keyedStore.js";
import { reportGone } from "../lost.js";
import { holdUnsaved } from "../unsaved.js";
import { memberNotFound } from "../../shared/errors.js";
import type { BoardDetails, MoveCardBody } from "../../shared/types.js";
import type { Change } from "./changes.js";

/**
 * The moves, deletions and removals of members of each board that are not yet saved. They are sent
 * one at a time, so that a deletion waits for the moves before it. They live
 * outside the screens, so that a failure is still reported to a user who has
 * left the board.
 */
export interface Changes {
  /** Not yet saved. The first one is being sent. */
  pending: Change[];
  error: string;
  /** The error tells of the deletion of a board or a card, so "My boards" shows it too. */
  forMyBoards: boolean;
}

const boards = createKeyedStore<number, Changes>({ pending: [], error: "", forMyBoards: false });
/** The removals (deletions, and removals of members) whose request has gone out. */
const sent = new WeakSet<Change>();
/** The removals that a save has stood in the way of since they were asked for. */
const blocked = new WeakMap<Change, "failed" | "unknown">();
/** The screen that shows a board now, told when a change has been answered. */
const screens = new Map<number, (saved?: Change) => void>();
const sending = new Set<number>();

holdUnsaved({
  has: () => boards.values().some((moves) => moves.pending.length > 0),
  drop: boards.clear,
});

export const { subscribe } = boards;
export const changesOf = boards.get;

// A save can fail long before the deletion behind it gets its turn.
onSaveFailed((scope, unknown) => {
  for (const boardId of boards.keys()) {
    for (const change of changesOf(boardId).pending) {
      if (!isRemoval(change) || !scopeOf(boardId, change)(scope)) continue;
      if (!unknown) blocked.set(change, "failed");
      else if (!blocked.has(change)) blocked.set(change, "unknown");
    }
  }
});

/** Whether "My boards" shows what became of this change. */
const toldOnMyBoards = (change: Change) =>
  change.kind === "deleteBoard" || change.kind === "deleteCard" || change.kind === "removeMember";

/** The errors that "My boards" shows: of those deletions, and of boards that are not on it. */
export const errorsForMyBoards = (here: Set<number> | undefined) =>
  boards
    .keys()
    .filter((id) => changesOf(id).error && (changesOf(id).forMyBoards || (here && !here.has(id))))
    .map((id) => ({ boardId: id, error: changesOf(id).error }));

/** The boards that are being deleted, as one value that can be compared. */
export const boardsBeingDeleted = () =>
  boards
    .keys()
    .filter((id) => changesOf(id).pending.some((change) => change.kind === "deleteBoard"))
    .join();

/** Takes something away, and so waits for the saves that it would undo. */
const isRemoval = (change: Change) => change.kind !== "card" && change.kind !== "list";

/**
 * Sends nothing more, because the session these changes were made in is over.
 * The one under way may still have been saved.
 */
export function haltChanges() {
  for (const boardId of boards.keys()) {
    const [first, ...rest] = changesOf(boardId).pending;
    if (!first) continue;
    // A removal that still waits was certainly not made.
    const failure = { status: 401, message: "Not logged in", maybeSaved: !isRemoval(first) || sent.has(first) };
    boards.update(boardId, {
      pending: [],
      error: describe(failure, first, rest),
      forMyBoards: [first, ...rest].some(toldOnMyBoards),
    });
  }
}

export function watch(boardId: number, answered: (saved?: Change) => void) {
  screens.set(boardId, answered);
  return () => void screens.delete(boardId);
}

export function dismissError(boardId: number) {
  boards.update(boardId, { error: "", forMyBoards: false });
}

export function sendChange(boardId: number, change: Change) {
  const { pending } = changesOf(boardId);
  boards.update(boardId, { pending: [...pending, change], error: "", forMyBoards: false });
  if (!sending.has(boardId)) void send(boardId);
}

/** The saves and the text that a removal would undo or take with it. */
export const scopeOf = (boardId: number, change: Change) => (scope: Scope) =>
  scope.boardId === boardId &&
  (change.kind !== "removeMember" || scope.assigningId === change.userId) &&
  (change.kind !== "deleteList" || scope.listId === change.listId) &&
  (change.kind !== "deleteCard" || scope.cardId === change.cardId);

setBeingDeletedCheck((boardId, cardId) =>
  changesOf(boardId).pending.some((change) => change.kind === "deleteCard" && change.cardId === cardId),
);

/** Closes the card window if a deletion took its card. */
function closeDeleted(boardId: number, change: Change) {
  const { card } = editingOf(boardId);
  if (!card) return;
  if (isRemoval(change) && scopeOf(boardId, change)(scopeOfCard(boardId, card))) closeCard(boardId);
}

function request(boardId: number, change: Change) {
  switch (change.kind) {
    case "card": {
      const body: MoveCardBody = { listId: change.listId, position: change.position };
      return api("POST", `/api/cards/${change.cardId}/move`, body);
    }
    case "list":
      return api("PATCH", `/api/lists/${change.listId}`, { position: change.position });
    case "deleteCard":
      return api("DELETE", `/api/cards/${change.cardId}`);
    case "deleteList":
      return api("DELETE", `/api/lists/${change.listId}`);
    case "deleteBoard":
      return api("DELETE", `/api/boards/${boardId}`);
    case "removeMember":
      return api("DELETE", `/api/boards/${boardId}/members/${change.userId}`);
  }
}

/** Sends the changes of one board one at a time, in the order they were made. */
async function send(boardId: number) {
  sending.add(boardId);
  let change: Change | undefined;
  while ((change = changesOf(boardId).pending[0])) {
    try {
      if (isRemoval(change)) {
        // Cards and lists still being added are deleted too, not left to fail.
        await settled(scopeOf(boardId, change));
        await cardSettled(scopeOf(boardId, change));
        if (changesOf(boardId).pending[0] !== change) continue;
        const why = blocked.get(change);
        if (why && change.kind === "removeMember") {
          // They may have been removed elsewhere, which may be why the save failed.
          const still = await isMember(boardId, change.userId);
          if (changesOf(boardId).pending[0] !== change) continue;
          if (still !== true) {
            const state = why === "failed" ? "was not saved" : "may have been saved";
            fail(
              boardId,
              change,
              still === false
                ? wasAlready(change)
                : `Did not send the removal of ${subject(change)}, because a change there ${state}.`,
            );
            continue;
          }
        }
        if (why) {
          const state = why === "failed" ? "was not saved" : "may have been saved";
          fail(boardId, change, `Did not ${words(change).verb} ${subject(change)}, because a change there ${state}.`);
          continue;
        }
        sent.add(change);
      }
      await request(boardId, change);
      // Dropped meanwhile, by a logout: there is nothing left to report to.
      if (changesOf(boardId).pending[0] !== change) continue;
      if (isRemoval(change)) discard(scopeOf(boardId, change));
      closeDeleted(boardId, change);
      // In one go, so that the screen never shows the old state.
      screens.get(boardId)?.(change);
      boards.update(boardId, { pending: changesOf(boardId).pending.slice(1) });
    } catch (failure) {
      if (changesOf(boardId).pending[0] !== change) continue;
      const { status } = failure as ApiError;
      // Removed from the board, or it was deleted: the server says the same.
      const board = status === 404 ? await statusOfBoard(boardId) : undefined;
      if (changesOf(boardId).pending[0] !== change) continue;
      // The later moves were placed as if this one had worked, so they go too.
      // Nothing depends on a deletion.
      const dropped = isRemoval(change) ? [] : changesOf(boardId).pending.slice(1);
      fail(boardId, change, describe(failure as ApiError, change, dropped, board), dropped.length);
      if (status === 404) {
        // It was to go anyway. Not on a board that is shut to the user, who may want the text.
        if (change.kind === "deleteCard" && board === 200) closeDeleted(boardId, change);
        reportGone(boardId);
      }
    }
  }
  sending.delete(boardId);
}

/** What asking for the board gives now: 200, 404, or why it could not be told. */
const statusOfBoard = (boardId: number) =>
  api("GET", `/api/boards/${boardId}`).then(
    () => 200,
    (failure: ApiError) => failure.status,
  );

/** Whether they are still on the board, or `undefined` when it cannot be told. */
const isMember = (boardId: number, userId: number) =>
  api<BoardDetails>("GET", `/api/boards/${boardId}`).then(
    (board) => board.members.some((member) => member.id === userId),
    () => undefined,
  );

/** How a message says what a change does. */
function words({ kind }: Change) {
  if (kind === "card" || kind === "list") return { verb: "move", past: "moved", gerund: "moving" };
  if (kind === "removeMember") return { verb: "remove", past: "removed", gerund: "removing" };
  return { verb: "delete", past: "deleted", gerund: "deleting" };
}

/** Takes the first change, and as many after it as depended on it, off the queue. */
function fail(boardId: number, change: Change, message: string, dependents = 0) {
  const { pending, error, forMyBoards } = changesOf(boardId);
  screens.get(boardId)?.();
  boards.update(boardId, {
    pending: pending.slice(1 + dependents),
    error: [error, message].filter(Boolean).join(" "),
    forMyBoards:
      forMyBoards || pending.slice(0, 1 + dependents).some(toldOnMyBoards),
  });
}

const wasAlready = (change: Change) => {
  const what = subject(change);
  return `${what[0]!.toUpperCase()}${what.slice(1)} was already ${words(change).past}.`;
};

/** The thing that a change is about, as a message names it. */
function subject(change: Change) {
  switch (change.kind) {
    case "card":
      return `"${change.title}"`;
    case "deleteCard":
      return `the card "${change.title}"`;
    case "deleteBoard":
      return `the board "${change.name}"`;
    case "removeMember":
      return `the member "${change.name}"`;
    default:
      return `the list "${change.name}"`;
  }
}

function describe(
  { status, message, maybeSaved }: Pick<ApiError, "status" | "message" | "maybeSaved">,
  failed: Change,
  dropped: Change[],
  /** What asking for the board gave after a 404. */
  board?: number,
) {
  const what = subject(failed);
  const sentence = what[0]!.toUpperCase() + what.slice(1);
  let first: string;
  const { verb, past } = words(failed);
  // The server checks who asks first, so this answer is only given about a member.
  const gone = status === 404 && message === memberNotFound;
  if (board === 404) first = `Could not ${verb} ${what}, because you can no longer see its board.`;
  // Without the board, a 404 does not tell what is missing, or why.
  else if (status === 404 && board !== 200 && !gone) first = `Could not ${verb} ${what}. ${message}.`;
  else if (isRemoval(failed)) {
    if (maybeSaved) first = `${sentence} may or may not have been ${past}. ${message}`;
    // Of a member, the answer may also be that the board is not there.
    else if (status === 404 && (failed.kind !== "removeMember" || gone)) first = wasAlready(failed);
    else first = `Could not ${verb} ${what}. ${message}`;
  } else if (maybeSaved) first = `The move of ${what} may or may not have been saved. ${message}`;
  else if (status === 404 || status === 400) first = `Could not move ${what}, because something there was deleted.`;
  else first = `Could not move ${what}, so it is back where it was. ${message}`;
  if (dropped.length === 0) return first;
  const names = dropped.map((change) =>
    isRemoval(change) ? `${words(change).gerund} ${subject(change)}` : subject(change),
  );
  const moves = dropped.filter((change) => !isRemoval(change));
  // After an unknown outcome, only the reload tells where things are.
  const back = maybeSaved || moves.length === 0 ? "" : moves.every((m) => m.kind === "card") ? " Those cards are back too." : " Those moves are undone too.";
  return `${first} Also not sent: ${[...new Set(names)].join(", ")}.${back}`;
}
