import { useEffect, useRef } from "react";
import type { Draft } from "./drafts.js";

/** Hands each saved result to the screen once. */
export function useSavedOutcome<Result>(
  outcome: Draft["outcome"],
  onSaved: (result: Result) => void,
  onUnsure: () => void,
) {
  const seen = useRef(outcome?.number ?? 0);
  useEffect(() => {
    if (!outcome || outcome.number <= seen.current) return;
    seen.current = outcome.number;
    if (outcome.maybeSaved) onUnsure();
    else onSaved(outcome.result as Result);
  }, [outcome, onSaved, onUnsure]);
}
