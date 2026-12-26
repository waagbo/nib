import { useSyncExternalStore } from "react";
import type { ApiError } from "./api.js";
import { createKeyedStore } from "./keyedStore.js";
import { holdUnsaved } from "./unsaved.js";

/**
 * The text of the "add" forms. It lives outside the screens, so that moving to
 * another screen, even during a save, loses nothing.
 */
export interface Draft {
  value: string;
  saving: boolean;
  error: string;
  /**
   * The last save that the screen has to act on, numbered so that it sees each
   * once: what was saved, or that nothing says whether it was.
   */
  outcome?: { number: number; maybeSaved: boolean; result?: unknown };
}

const drafts = createKeyedStore<string, Draft>({ value: "", saving: false, error: "" });

/** Raised when the drafts are dropped, so that a save still under way says nothing more. */
let dropped = 0;

holdUnsaved({
  has: () => drafts.values().some((draft) => draft.value.trim() !== ""),
  drop() {
    dropped++;
    drafts.clear();
  },
});

export function useDraft(key: string, save: (value: string) => Promise<unknown>) {
  const draft = useSyncExternalStore(drafts.subscribe, () => drafts.get(key));

  async function submit() {
    const { value, saving, outcome } = drafts.get(key);
    if (saving) return;
    const number = (outcome?.number ?? 0) + 1;
    const mine = dropped;
    drafts.update(key, { saving: true, error: "" });
    try {
      const result = await save(value);
      if (mine !== dropped) return;
      // What was typed during the save stays.
      const current = drafts.get(key).value;
      drafts.update(key, {
        saving: false,
        value: current === value ? "" : current,
        outcome: { number, maybeSaved: false, result },
      });
    } catch (failure) {
      if (mine !== dropped) return;
      const { message, maybeSaved } = failure as ApiError;
      drafts.update(key, {
        saving: false,
        error: maybeSaved
          ? `It may have been saved. Check before you try again. ${message}`
          : `Not saved: ${message}`,
        ...(maybeSaved && { outcome: { number, maybeSaved } }),
      });
    }
  }

  return { ...draft, setValue: (value: string) => drafts.update(key, { value }), submit };
}
