import { api } from "./api.js";
import { useDraft, type Scope } from "./drafts.js";
import { useSavedOutcome } from "./useSavedOutcome.js";

interface Props<Result> {
  label: string;
  /** The grey text in the empty field, when the label is too long for it. */
  placeholder?: string;
  button: string;
  /** The API path that takes `{ [field]: text }`. */
  path: string;
  field: "name" | "title" | "email";
  scope?: Scope;
  onSaved: (result: Result) => void;
  /** Reloads the screen: it may or may not have been saved. */
  onUnsure: () => void;
}

export function AddForm<Result>({ label, placeholder = label, button, path, field, scope, onSaved, onUnsure }: Props<Result>) {
  const draft = useDraft(path, (value) => api<Result>("POST", path, { [field]: value }), scope);
  useSavedOutcome(draft.outcome, onSaved, onUnsure);

  return (
    <form
      className="add"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void draft.submit();
      }}
    >
      <input
        type={field === "email" ? "email" : undefined}
        autoComplete="off"
        aria-label={label}
        placeholder={placeholder} value={draft.value} onChange={(e) => draft.setValue(e.target.value)} />
      <button disabled={draft.saving}>{draft.saving ? "Saving…" : button}</button>
      {draft.error && (
        <p role="alert" className="error">
          {draft.error}
        </p>
      )}
    </form>
  );
}
