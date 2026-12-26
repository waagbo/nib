import { useSyncExternalStore } from "react";
import { holdUnsaved } from "./unsaved.js";

/**
 * The text of the "add" forms. It lives outside the screens, so that moving to
 * another screen, even during a save, loses nothing.
 */
export interface Draft {
  value: string;
  saving: boolean;
  error: string;
  /** The last thing that was saved, numbered so that a screen sees each once. */
  saved?: { number: number; result: unknown };
}

const empty: Draft = { value: "", saving: false, error: "" };
const drafts = new Map<string, Draft>();
const listeners = new Set<() => void>();

function update(key: string, change: Partial<Draft>) {
  drafts.set(key, { ...(drafts.get(key) ?? empty), ...change });
  listeners.forEach((listener) => listener());
}

holdUnsaved(() => [...drafts.values()].some((draft) => draft.value.trim() !== ""));

export function useDraft(key: string, save: (value: string) => Promise<unknown>) {
  const draft = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => drafts.get(key) ?? empty,
  );

  async function submit() {
    const { value, saving, saved } = drafts.get(key) ?? empty;
    if (saving) return;
    update(key, { saving: true, error: "" });
    try {
      const result = await save(value);
      // What was typed during the save stays.
      const current = drafts.get(key)!.value;
      update(key, {
        saving: false,
        value: current === value ? "" : current,
        saved: { number: (saved?.number ?? 0) + 1, result },
      });
    } catch (error) {
      update(key, { saving: false, error: (error as Error).message });
    }
  }

  return { ...draft, setValue: (value: string) => update(key, { value }), submit };
}
