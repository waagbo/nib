import type { ReactNode } from "react";
import { api } from "./api.js";
import { useDraft, type Scope } from "./drafts.js";
import { useSavedOutcome } from "./useSavedOutcome.js";

interface Props<Result> {
  heading: "h1" | "h2";
  kind: "board" | "list";
  name: string;
  path: string;
  scope: Scope;
  /** False for one who may not rename. */
  allowed?: boolean;
  onSaved: (result: Result) => void;
  onUnsure: () => void;
  /** More controls beside the title. */
  children?: ReactNode;
}

/** A heading that turns into a form to rename what it names. */
export function RenamableTitle<Result>(props: Props<Result>) {
  const { heading: Heading, kind, name, path, scope, allowed = true, onSaved, onUnsure, children } = props;
  const draft = useDraft(path, (value) => api<Result>("PATCH", path, { name: value }), scope);
  useSavedOutcome(draft.outcome, onSaved, onUnsure);

  if (draft.original === undefined) {
    return (
      <div className="title">
        <Heading>{name}</Heading>
        {allowed && (
          <>
            <button aria-label={`Rename ${kind}`} onClick={() => draft.rename(name)}>
              Rename
            </button>
            {children}
          </>
        )}
      </div>
    );
  }
  return (
    <form
      className="add title"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void draft.submit();
      }}
    >
      <input
        aria-label={kind === "board" ? "Board name" : "List name"}
        autoFocus
        value={draft.value}
        onChange={(event) => draft.setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && !draft.saving) draft.cancel();
        }}
      />
      <button disabled={draft.saving}>{draft.saving ? "Saving…" : "Save"}</button>
      <button type="button" disabled={draft.saving} onClick={draft.cancel}>
        Cancel
      </button>
      {draft.error && (
        <p role="alert" className="error">
          {draft.error}
        </p>
      )}
    </form>
  );
}
