import type { Card } from "../shared/types.js";
import { api, type ApiError } from "./api.js";
import { saveFailed, type Scope } from "./drafts.js";
import { createKeyedStore } from "./keyedStore.js";
import { reportGone } from "./lost.js";
import { holdUnsaved } from "./unsaved.js";

/** What the card window edits, as its inputs hold it. */
export interface Fields {
  title: string;
  description: string;
  /** "" for none. */
  dueDate: string;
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
  saving: boolean;
  error: string;
  /** The card turned out to be deleted. */
  gone: boolean;
  /** Its board is gone too, with no screen for it, and a save is still under way. */
  boardGone?: boolean;
  /** Stands for the save under way. A late answer to another one says nothing. */
  request?: object;
}

const boards = createKeyedStore<number, Editing>({ edits: {}, saving: false, error: "", gone: false });

export const { subscribe } = boards;
export const editingOf = boards.get;

export const fieldsOf = ({ title, description, dueDate }: Card): Fields => ({
  title,
  description,
  dueDate: dueDate ?? "",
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

export const isChanged = (editing: Editing) => Object.keys(changed(editing)).length > 0;

holdUnsaved({
  has: () => boards.values().some((editing) => editing.saving || (!editing.gone && isChanged(editing))),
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
  if (card && !saving && !error && !isChanged(editing) && !beingDeleted(boardId, card.id)) closeCard(boardId);
}

export function edit(boardId: number, field: keyof Fields, value: string) {
  const { card, edits, saving } = editingOf(boardId);
  const next = { ...edits, [field]: value };
  // Typed back to what it was: it follows the card again. Not during a save,
  // which is about to change what "what it was" means.
  if (!saving && value === fieldsOf(card!)[field]) delete next[field];
  boards.update(boardId, { edits: next });
}

export const refuse = (boardId: number, error: string) => boards.update(boardId, { error });

/**
 * The open card as the board has it now, or `undefined` when it is not there any
 * more. It may be told late, after the window closed, which then stays closed.
 */
export function follow(boardId: number, cardId: number, card: Card | undefined) {
  if (editingOf(boardId).card?.id !== cardId) return;
  if (card) boards.update(boardId, { card });
  else boards.update(boardId, { gone: true, error: "" });
}

/** Says what was typed for a board that has no screen left, and lets go of it. */
function lose(boardId: number) {
  const editing = editingOf(boardId);
  const typed = Object.values(changed(editing))
    .filter((value) => value.trim() !== "")
    .map((value) => `"${value.trim()}"`);
  closeCard(boardId);
  if (typed.length > 0) {
    reportGone(boardId, `The card "${editing.card!.title}" no longer exists, so this was not saved: ${typed.join(", ")}`);
  }
}

export function loseCardsOfGoneBoards(isGone: (boardId: number) => boolean) {
  for (const boardId of boards.keys().filter(isGone)) {
    if (editingOf(boardId).saving) boards.update(boardId, { boardGone: true });
    else lose(boardId);
  }
}

const scopeOfCard = (boardId: number, { id, listId, title }: Card): Scope => ({
  boardId,
  listId,
  cardId: id,
  what: `The card "${title}"`,
});

/** Waits until no save of a card in scope is under way. */
export function cardSettled(filter: (scope: Scope) => boolean): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      const busy = boards.keys().some((id) => {
        const { card, saving } = editingOf(id);
        return saving && filter(scopeOfCard(id, card!));
      });
      if (busy) return;
      unsubscribe();
      resolve();
    };
    const unsubscribe = boards.subscribe(check);
    check();
  });
}

/** The screen that shows a board now, told what a save did. */
const screens = new Map<number, (saved?: Card) => void>();

export function watchCard(boardId: number, answered: (saved?: Card) => void) {
  screens.set(boardId, answered);
  return () => void screens.delete(boardId);
}

/** Whether a deletion of the card is waiting, which the change queue knows. */
let beingDeleted: (boardId: number, cardId: number) => boolean = () => false;
export const askWhetherBeingDeleted = (ask: typeof beingDeleted) => void (beingDeleted = ask);

export async function saveCard(boardId: number) {
  const editing = editingOf(boardId);
  const { card, edits, saving, gone } = editing;
  if (!card || saving || gone) return;
  const { dueDate, ...texts } = changed(editing);
  const body = { ...texts, ...(dueDate !== undefined && { dueDate: dueDate || null }) };
  if (Object.keys(body).length === 0) return closeCard(boardId);
  const request = {};
  boards.update(boardId, { saving: true, error: "", request });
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
    if (isChanged(next) || beingDeleted(boardId, card.id)) boards.update(boardId, next);
    else closeCard(boardId);
  } catch (failure) {
    if (editingOf(boardId).request !== request) return;
    const { status, message, maybeSaved } = failure as ApiError;
    if (status === 404) {
      boards.update(boardId, { saving: false, gone: true });
      // The screen reloads, to show what there is now.
      reportGone(boardId);
    } else {
      // Before the state changes, which may let a waiting deletion go ahead.
      saveFailed(scopeOfCard(boardId, card), maybeSaved);
      boards.update(boardId, {
        saving: false,
        error: maybeSaved
          ? `It may have been saved. Check before you try again. ${message}`
          : `Not saved: ${message}`,
      });
      if (maybeSaved) screens.get(boardId)?.();
    }
    if (editingOf(boardId).boardGone) lose(boardId);
  }
}
