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
}

export function AddForm<Result>({ label, button, path, field, onSaved }: Props<Result>) {
  const draft = useDraft(path, (value) => api<Result>("POST", path, { [field]: value }));
  const seen = useRef(draft.saved?.number ?? 0);

  useEffect(() => {
    if (draft.saved && draft.saved.number > seen.current) {
      seen.current = draft.saved.number;
      onSaved(draft.saved.result as Result);
    }
  }, [draft.saved, onSaved]);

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
          Not saved: {draft.error}
        </p>
      )}
    </form>
  );
}
