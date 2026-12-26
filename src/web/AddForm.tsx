import { useEffect, useRef } from "react";
import { api } from "./api.js";
import { useDraft } from "./drafts.js";

interface Props<Result> {
  label: string;
  button: string;
  /** The API path that takes `{ [field]: text }`. */
  path: string;
  field: "name" | "title";
  onSaved: (result: Result) => void;
  /** Reloads the screen: it may or may not have been saved. */
  onUnsure: () => void;
}

export function AddForm<Result>({ label, button, path, field, onSaved, onUnsure }: Props<Result>) {
  const draft = useDraft(path, (value) => api<Result>("POST", path, { [field]: value }));
  const seen = useRef(draft.outcome?.number ?? 0);

  useEffect(() => {
    const { outcome } = draft;
    if (!outcome || outcome.number <= seen.current) return;
    seen.current = outcome.number;
    if (outcome.maybeSaved) onUnsure();
    else onSaved(outcome.result as Result);
  }, [draft.outcome, onSaved, onUnsure]);

  return (
    <form
      className="add"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void draft.submit();
      }}
    >
      <input aria-label={label} placeholder={label} value={draft.value} onChange={(e) => draft.setValue(e.target.value)} />
      <button disabled={draft.saving}>{draft.saving ? "Saving…" : button}</button>
      {draft.error && (
        <p role="alert" className="error">
          {draft.error}
        </p>
      )}
    </form>
  );
}
