import { assigneeNotMember } from "../shared/errors.js";
import type { Card } from "../shared/types.js";
import { api, type ApiError } from "./api.js";
import { saveFailed, type Scope } from "./drafts.js";
import { createKeyedStore } from "./keyedStore.js";
import { reportGone } from "./lost.js";
import { noLongerExists, saveFailure } from "./messages.js";
import { holdUnsaved } from "./unsaved.js";

/** What the card window edits, as its inputs hold it. */
export interface Fields {
  title: string;
  description: string;
  /** "" for none. */
  dueDate: string;
  /** The id of a member, or "" for no one. */
  assigneeId: string;
}

/**
 * The card that is open on a board, and what was typed in it. It lives outside
 * the screens, so that leaving the board, even during a save, loses nothing.
 */
export interface Editing {
  /** As the server last had it. No card is open without one. */
  card?: Card;
  /** The fields typed in. The others follow the card. */
  edits: Partial<Fields>;
  /** The name of the member picked as assignee, who may be removed before the save. */
  chosenName?: string;
  /** The member whom the save under way gives the card to. */
  assigningId?: number;
  saving: boolean;
  error: string;
  /** The card turned out to be deleted. */
  deleted: boolean;
  /** Its board is deleted too, with no screen for it, and a save is still under way. */
  boardDeleted?: boolean;
  /**
   * A due date of which only a part is typed, which no value holds: in the
   * input now, or lost with the input when the user left the board.
   */
  partDate?: "typing" | "lost";
  /** The save failed with no board screen to show it, so "My boards" does. */
  failedElsewhere?: boolean;
  /** Stands for the save under way. A late answer to another one says nothing. */
  request?: object;
}

const boards = createKeyedStore<number, Editing>({ edits: {}, saving: false, error: "", deleted: false });

export const { subscribe } = boards;
export const editingOf = boards.get;

export const fieldsOf = ({ title, description, dueDate, assigneeId }: Card): Fields => ({
  title,
  description,
  dueDate: dueDate ?? "",
  assigneeId: assigneeId === null ? "" : String(assigneeId),
});

/** The fields that differ from the card, which are what a save sends. */
export function changed({ card, edits }: Editing): Partial<Fields> {
  if (!card) return {};
  const saved = fieldsOf(card);
  return Object.fromEntries(
    Object.entries(edits).filter(([field, value]) => {
      // The server trims a title.
      return (field === "title" ? value.trim() : value) !== saved[field as keyof Fields];
    }),
  );
}

export const isUnsaved = (editing: Editing) =>
  editing.partDate !== undefined || Object.keys(changed(editing)).length > 0;

holdUnsaved({
  has: () => boards.values().some((editing) => editing.saving || (!editing.deleted && isUnsaved(editing))),
  drop: boards.clear,
});

export function openCard(boardId: number, card: Card) {
  boards.delete(boardId);
  boards.update(boardId, { card });
}

export const closeCard = boards.delete;

/** For leaving the board: a window with nothing to tell is not opened again. */
export function closeIfClean(boardId: number) {
  const editing = editingOf(boardId);
  const { card, saving, error } = editing;
  if (card && !saving && !error && !isUnsaved(editing) && !beingDeleted(boardId, card.id)) return closeCard(boardId);
  // The input goes with the screen, and no other can be given what it held.
  if (editing.partDate === "typing") {
    // The saved date stays, rather than the empty one that a part reads as.
    const { dueDate: _, ...edits } = editing.edits;
    boards.update(boardId, { partDate: "lost", edits });
  }
}

/** Told what the date input holds after a key or a change. */
export function noteDate(boardId: number, partly: boolean, changedValue: boolean) {
  const { partDate } = editingOf(boardId);
  // Keys that change nothing do not bring back what was lost.
  const next = partly ? "typing" : partDate === "lost" && !changedValue ? "lost" : undefined;
  if (next !== partDate) boards.update(boardId, { partDate: next });
}

export function edit(boardId: number, field: keyof Fields, value: string, chosenName?: string) {
  const { card, edits, saving } = editingOf(boardId);
  const next = { ...edits, [field]: value };
  // Typed back to what it was: it follows the card again. Not during a save,
  // which is about to change what "what it was" means.
  if (!saving && value === fieldsOf(card!)[field]) delete next[field];
  boards.update(boardId, { edits: next, ...(field === "assigneeId" && { chosenName }) });
}

export const refuse = (boardId: number, error: string) => boards.update(boardId, { error });

/**
 * The open card as the board has it now, or `undefined` when it is not there any
 * more. It may be told late, after the window closed, which then stays closed.
 */
export function follow(boardId: number, cardId: number, card: Card | undefined) {
  if (editingOf(boardId).card?.id !== cardId) return;
  if (card) boards.update(boardId, { card });
  else boards.update(boardId, { deleted: true, error: "" });
}

/** Says what was typed for a board that has no screen left, and lets go of it. */
function lose(boardId: number) {
  const editing = editingOf(boardId);
  const { assigneeId, ...texts } = changed(editing);
  const typed = Object.values(texts).filter((value) => value.trim() !== "");
  if (assigneeId !== undefined) typed.push(`assigned to ${assigneeId ? editing.chosenName : "no one"}`);
  if (editing.partDate) typed.push("part of a due date");
  closeCard(boardId);
  if (typed.length > 0) reportGone(boardId, noLongerExists(`The card "${editing.card!.title}"`, typed));
}

export function loseCardsOfDeletedBoards(isDeleted: (boardId: number) => boolean) {
  for (const boardId of boards.keys().filter(isDeleted)) {
    if (editingOf(boardId).saving) boards.update(boardId, { boardDeleted: true });
    else lose(boardId);
  }
}

export const scopeOfCard = (boardId: number, { id, listId, title }: Card, assigningId?: number): Scope => ({
  assigningId,
  boardId,
  listId,
  cardId: id,
  what: `The card "${title}"`,
});

/** Waits until no save of a card in scope is under way. */
export const cardSettled = (filter: (scope: Scope) => boolean) =>
  boards.until(() =>
    boards.keys().every((id) => {
      const { card, saving, assigningId } = editingOf(id);
      return !saving || !filter(scopeOfCard(id, card!, assigningId));
    }),
  );

/** The failed saves that no board screen has shown. */
export const failedSaves = () =>
  boards.keys().flatMap((boardId) => {
    const { card, error, deleted, failedElsewhere } = editingOf(boardId);
    if (!failedElsewhere) return [];
    const what = `The card "${card!.title}"`;
    const message = deleted ? `${what} can no longer be found, so your changes are not saved.` : `${what}: ${error}`;
    return [{ boardId, message }];
  });

export const dismissFailedSave = (boardId: number) => boards.update(boardId, { failedElsewhere: false });

/** The screen that shows a board now, told what a save did. */
const screens = new Map<number, (saved?: Card) => void>();

export function watchCard(boardId: number, answered: (saved?: Card) => void) {
  screens.set(boardId, answered);
  // The window shows the failure now.
  if (editingOf(boardId).failedElsewhere) dismissFailedSave(boardId);
  return () => void screens.delete(boardId);
}

/** Whether a deletion of the card is waiting, which the change queue knows. */
let beingDeleted: (boardId: number, cardId: number) => boolean = () => false;
export const setBeingDeletedCheck = (ask: typeof beingDeleted) => void (beingDeleted = ask);

export async function saveCard(boardId: number) {
  const editing = editingOf(boardId);
  const { card, edits, saving, deleted } = editing;
  if (!card || saving || deleted) return;
  const { dueDate, assigneeId, ...texts } = changed(editing);
  const body = {
    ...texts,
    ...(dueDate !== undefined && { dueDate: dueDate || null }),
    ...(assigneeId !== undefined && { assigneeId: assigneeId ? Number(assigneeId) : null }),
  };
  const assigningId = body.assigneeId ?? undefined;
  // A part that was lost has been said, and Save goes on without it.
  if (Object.keys(body).length === 0) return closeCard(boardId);
  const request = {};
  boards.update(boardId, { saving: true, error: "", request, assigningId, partDate: undefined, failedElsewhere: false });
  try {
    const saved = await api<Card>("PATCH", `/api/cards/${card.id}`, body);
    if (editingOf(boardId).request !== request) return;
    // What was typed during the save stays.
    const current = editingOf(boardId).edits;
    const later = Object.fromEntries(
      Object.entries(current).filter(([field, value]) => value !== edits[field as keyof Fields]),
    );
    const next = { ...editingOf(boardId), card: saved, edits: later, saving: false };
    screens.get(boardId)?.(saved);
    // While a deletion waits, the window stays to show it.
    if (isUnsaved(next) || beingDeleted(boardId, card.id)) boards.update(boardId, next);
    else closeCard(boardId);
  } catch (failure) {
    if (editingOf(boardId).request !== request) return;
    const { status, message, maybeSaved } = failure as ApiError;
    const failedElsewhere = !screens.has(boardId);
    if (status === 404) {
      boards.update(boardId, { saving: false, deleted: true, failedElsewhere });
      // The screen reloads, to show what there is now.
      reportGone(boardId);
    } else {
      // Before the state changes, which may let a waiting deletion go ahead.
      saveFailed(scopeOfCard(boardId, card, assigningId), maybeSaved);
      // The one refusal that the user can bring about: the assignee was removed meanwhile.
      const removed = status === 400 && assigningId !== undefined && message === assigneeNotMember;
      boards.update(boardId, {
        saving: false,
        error: saveFailure(removed ? `${editing.chosenName} is no longer a member of this board.` : message, maybeSaved),
        failedElsewhere,
      });
      // To show what there is now.
      if (maybeSaved || removed) screens.get(boardId)?.();
    }
    if (editingOf(boardId).boardDeleted) lose(boardId);
  }
}
