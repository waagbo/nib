import { useSyncExternalStore } from "react";
import type { ApiError } from "./api.js";
import { createKeyedStore } from "./keyedStore.js";
import { reportGone } from "./lost.js";
import { holdUnsaved } from "./unsaved.js";

/** What the text is for: a board, or one list of it. */
export interface Scope {
  boardId: number;
  listId?: number;
  /** Set for the text of the card window. */
  cardId?: number;
  /** Such as `The list "Done"`, to name it once it is gone. */
  what: string;
}

/**
 * The text of the "add" and "rename" forms. It lives outside the screens, so
 * that moving to another screen, even during a save, loses nothing.
 */
export interface Draft {
  value: string;
  saving: boolean;
  error: string;
  /** Set while renaming: the name that the text started from. */
  original?: string;
  scope?: Scope;
  /** Its board or list turned out to be gone while it was being saved. */
  gone?: boolean;
  /** Stands for the save under way. A late answer to another one says nothing. */
  request?: object;
  /**
   * The last save that the screen has to act on, numbered so that it sees each
   * once: what was saved, or that nothing says whether it was.
   */
  outcome?: { number: number; maybeSaved: boolean; result?: unknown };
}

const drafts = createKeyedStore<string, Draft>({ value: "", saving: false, error: "" });

const typed = ({ value, original }: Draft) => value.trim() !== "" && value.trim() !== original;

holdUnsaved({
  has: () => drafts.values().some(typed),
  drop: drafts.clear,
});

/** Told of each save that fails, with whether it may have been made all the same. */
const failureListeners: ((scope: Scope, unknown: boolean) => void)[] = [];
export const onSaveFailed = (listener: (typeof failureListeners)[number]) => void failureListeners.push(listener);
export const saveFailed = (scope: Scope, unknown: boolean) =>
  failureListeners.forEach((listener) => listener(scope, unknown));

type Filter = (scope: Scope) => boolean;
const within = (filter: Filter) => drafts.keys().filter((key) => {
  const { scope } = drafts.get(key);
  return scope !== undefined && filter(scope);
});

export const hasTyped = (filter: Filter) => within(filter).some((key) => typed(drafts.get(key)));

/** Removes the text without a word, because its owner chose to delete the thing. */
export const discard = (filter: Filter) => within(filter).forEach(drafts.delete);

/** The thing is gone: its text no longer counts as unsaved, and is shown once. */
function lose(key: string) {
  const draft = drafts.get(key);
  const { boardId, what } = draft.scope!;
  drafts.delete(key);
  reportGone(boardId, typed(draft) ? `${what} no longer exists, so this was not saved: "${draft.value.trim()}"` : undefined);
}

/** Loses the text for things that are gone. A save under way does so when it ends. */
export function loseGone(filter: Filter) {
  for (const key of within(filter)) {
    const { saving, gone } = drafts.get(key);
    if (!saving) lose(key);
    else if (!gone) drafts.update(key, { gone: true });
  }
}

/** Waits until no save is under way. */
export function settled(filter: Filter): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (within(filter).some((key) => drafts.get(key).saving)) return;
      unsubscribe();
      resolve();
    };
    const unsubscribe = drafts.subscribe(check);
    check();
  });
}

export function useDraft(key: string, save: (value: string) => Promise<unknown>, scope?: Scope) {
  const draft = useSyncExternalStore(drafts.subscribe, () => drafts.get(key));

  // Ends a rename. The last outcome stays, so that the numbering goes on and the
  // screen does not take the next save for one it has seen.
  const cancel = () =>
    drafts.update(key, { value: "", original: undefined, error: "", saving: false, request: undefined });

  async function submit() {
    const { value, saving, outcome, original } = drafts.get(key);
    if (saving) return;
    // A name that was not changed is not sent, so as not to undo another's.
    if (original !== undefined && value.trim() === original) return cancel();
    const number = (outcome?.number ?? 0) + 1;
    const request = {};
    drafts.update(key, { saving: true, error: "", request, scope });
    try {
      const result = await save(value);
      if (drafts.get(key).request !== request) return;
      // What was typed during the save stays.
      const current = drafts.get(key).value;
      const unchanged = current === value;
      drafts.update(key, {
        saving: false,
        value: unchanged ? "" : current,
        // A rename is over, unless more was typed.
        original: original === undefined || unchanged ? undefined : value.trim(),
        outcome: { number, maybeSaved: false, result },
      });
      if (drafts.get(key).gone) lose(key);
    } catch (failure) {
      if (drafts.get(key).request !== request) return;
      const { status, message, maybeSaved } = failure as ApiError;
      // Before the state changes, which may let a waiting deletion go ahead.
      if (scope) saveFailed(scope, maybeSaved);
      if (scope && (status === 404 || drafts.get(key).gone)) return lose(key);
      drafts.update(key, {
        saving: false,
        error: maybeSaved
          ? `It may have been saved. Check before you try again. ${message}`
          : `Not saved: ${message}`,
        ...(maybeSaved && { outcome: { number, maybeSaved } }),
      });
    }
  }

  return {
    ...draft,
    setValue: (value: string) => drafts.update(key, { value, scope }),
    rename: (name: string) => drafts.update(key, { value: name, original: name, scope }),
    cancel,
    submit,
  };
}

