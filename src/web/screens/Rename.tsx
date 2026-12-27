import { useEffect, useRef, type FormEvent } from 'react';
import type { BoardStore } from '../boardStore.js';
import { giveUpRename, isRenamed, renames, saveName, startRename, typeName } from '../renames.js';
import { FormError } from '../states.js';
import { useStore } from '../store.js';

/** A button that opens a form for the new name of the board, or of one of its lists. */
export function Rename({
  board,
  listId,
  name,
  disabled,
}: {
  board: BoardStore;
  listId?: string;
  name: string;
  disabled: boolean;
}) {
  const id = listId ?? board.id;
  const what = listId ? 'list' : 'board';
  const draft = useStore(renames.get(id));
  const open = draft.typed !== undefined;
  const input = useRef<HTMLInputElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  /** The user opened or closed the form here, so the focus goes where they are. */
  const moveFocus = useRef(false);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    // Not away from something else that the user has gone to meanwhile.
    if (open) input.current?.select();
    else if (document.activeElement === document.body) button.current?.focus();
  }, [open]);

  function cancel() {
    if (draft.saving) return;
    if (isRenamed(board.contents.get().data, draft) && !window.confirm('Discard the new name?')) return;
    moveFocus.current = true;
    giveUpRename(id);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    moveFocus.current = true;
    void saveName(board, id);
  }

  if (!open) {
    return (
      <button
        type="button"
        ref={button}
        disabled={disabled}
        onClick={() => {
          moveFocus.current = true;
          startRename(board.id, listId, name);
        }}
      >
        Rename {what}
      </button>
    );
  }
  return (
    <form
      onSubmit={submit}
      noValidate
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.nativeEvent.isComposing) cancel();
      }}
    >
      <label>
        Name of the {what}{' '}
        <input
          ref={input}
          disabled={disabled}
          value={draft.touched ? draft.typed : name}
          onChange={(event) => typeName(id, event.target.value)}
        />
      </label>{' '}
      <button disabled={draft.saving || disabled}>{draft.saving ? 'Saving…' : 'Save name'}</button>{' '}
      <button type="button" disabled={draft.saving || disabled} onClick={cancel}>
        Cancel
      </button>
      <FormError message={draft.error} />
    </form>
  );
}
