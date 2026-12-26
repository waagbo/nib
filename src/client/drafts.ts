import { useCallback, useEffect, useRef } from "react";
import { notify } from "./notices.js";

interface Draft { text: string | null; discarded: boolean }
const drafts = new Set<Draft>();

const unsaved = () => [...drafts].filter((draft) => draft.text !== null && !draft.discarded);
export const hasUnsaved = () => unsaved().length > 0;
export const discardUnsaved = () => drafts.forEach((draft) => (draft.discarded = true));
export const mayDiscard = () => !hasUnsaved() || window.confirm("Discard what you have typed?");

/**
 * Tracks typed text that is not saved yet (`null` when there is none). If the
 * form goes away without the user choosing to drop it, for instance because
 * someone else deleted the list, the text is shown to the user instead.
 * Returns the call that drops it on purpose.
 */
export function useUnsaved(text: string | null) {
  const draft = useRef<Draft>({ text: null, discarded: false });
  if (draft.current.text !== text) draft.current.discarded = false;
  draft.current.text = text;
  useEffect(() => {
    const own = draft.current;
    drafts.add(own);
    return () => {
      drafts.delete(own);
      if (own.text && !own.discarded) notify(`Not saved: “${own.text}”`, "unsent");
    };
  }, []);
  return useCallback(() => { draft.current.discarded = true; }, []);
}

window.addEventListener("beforeunload", (event) => {
  if (hasUnsaved()) event.preventDefault();
});
