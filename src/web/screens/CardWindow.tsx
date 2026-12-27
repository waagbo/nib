import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { BoardContents, Card } from '../../shared/api.js';
import type { BoardStore } from '../boardStore.js';
import { asTyped, cardDrafts, discardDraft, isChanged, saveCard, typeInCard, type CardField } from '../cardDrafts.js';
import { Failed, FormError, Loading } from '../states.js';
import { useStore } from '../store.js';

/** A card on top of the board, with all of its fields. */
export function CardWindow({ board, contents, cardId }: { board: BoardStore; contents: BoardContents; cardId: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { loading, failure } = useStore(board.contents);
  const draft = useStore(cardDrafts.get(cardId));
  const list = contents.lists.find((each) => each.cards.some((card) => card.id === cardId));
  const card = list?.cards.find((each) => each.id === cardId);
  /** The card as it was last seen, for when it has been deleted. */
  const [seen, setSeen] = useState(card);
  if (card && card !== seen) setSeen(card);
  const badDate = useRef<HTMLInputElement>(null);

  // A layout effect, so that it closes the dialog while that is still on the page.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    // Someone else may have changed, moved or deleted the card since the board was read.
    void board.contents.load();
    // Closing, not only removing, gives the focus back to where it was.
    return () => element.close();
  }, [board]);

  const shut = () => board.window.set({ cardId: undefined, listId: undefined });

  function close() {
    const { changes, saving } = draft;
    const lost = card
      ? isChanged(draft) || badDate.current?.validity.badInput
      : changes.title !== undefined || changes.description !== undefined;
    const question = saving
      ? 'Your changes are still being saved. Close the card anyway?'
      : lost && 'You have unsaved changes to this card. Close and lose them?';
    if (question && !window.confirm(question)) return;
    discardDraft(cardId);
    shut();
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Card"
      // Handled here, because a browser may close a dialog on the second Escape whatever it is told.
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
        event.preventDefault();
        close();
      }}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <button type="button" onClick={close}>
        Close
      </button>
      {loading && <Loading />}
      {failure && <Failed message={failure.message} retry={board.contents.load} />}
      {card ? (
        <CardForm board={board} contents={contents} card={card} listName={list!.name} dateInput={badDate} close={shut} />
      ) : (
        <>
          <p role="alert">This card has been deleted.</p>
          {(['title', 'description'] as const).map(
            (field) =>
              draft.changes[field] !== undefined && (
                <div key={field}>
                  <label htmlFor={`card-lost-${field}`}>Your unsaved {field}</label>
                  <textarea id={`card-lost-${field}`} readOnly value={draft.changes[field]} />
                </div>
              ),
          )}
        </>
      )}
    </dialog>
  );
}

function CardForm({
  board,
  contents,
  card,
  listName,
  dateInput,
  close,
}: {
  board: BoardStore;
  contents: BoardContents;
  card: Card;
  listName: string;
  dateInput: React.RefObject<HTMLInputElement | null>;
  close: () => void;
}) {
  const draft = useStore(cardDrafts.get(card.id));
  const openedOn = useStore(board.window).listId;
  const { pending, errors } = useStore(board.deletions);
  const deleting = pending.includes(card.id);
  const [dateError, setDateError] = useState('');

  const value = (field: CardField) => draft.changes[field] ?? asTyped(card, field);
  const input = (field: CardField) => ({
    value: value(field),
    disabled: deleting,
    onChange: (event: { target: { value: string } }) => typeInCard(contents.id, card, field, event.target.value),
  });
  const assignee = value('assigneeId');

  function save(event: FormEvent) {
    event.preventDefault();
    // A date typed in part reads as empty, which would take the saved date away.
    const partial = dateInput.current?.validity.badInput;
    setDateError(partial ? 'Enter a whole date, or clear it.' : '');
    if (!partial) void saveCard(board, card.id);
  }

  async function remove() {
    const title = card.title;
    const andChanges = isChanged(draft) ? ' and your unsaved changes to it' : '';
    if (!window.confirm(`Delete the card “${title}”${andChanges}? This cannot be undone.`)) return;
    if (!(await board.deleteCard(card.id, title))) return;
    discardDraft(card.id);
    if (board.window.get().cardId === card.id) close();
  }

  return (
    <form onSubmit={save} noValidate>
      <p>In the list “{listName}”.</p>
      {openedOn && !contents.lists.find((list) => list.id === openedOn)?.cards.some((each) => each.id === card.id) && (
        <p role="alert">This card has been moved to the list “{listName}”.</p>
      )}
      <label htmlFor="card-title">Title</label>
      <input id={`card-title`} {...input('title')} />
      <label htmlFor="card-description">Description</label>
      <textarea rows={6} id={`card-description`} {...input('description')} />
      <label htmlFor="card-dueDate">Due date</label>
      <input ref={dateInput} type="date" max="9999-12-31" id={`card-dueDate`} {...input('dueDate')} />
      <label htmlFor="card-assigneeId">Assignee</label>
      <select id={`card-assigneeId`} {...input('assigneeId')}>
        <option value="">Nobody</option>
        {contents.members.map((member) => (
          <option key={member.id} value={member.id}>
            {member.name} ({member.email})
          </option>
        ))}
        {assignee && !contents.members.some((member) => member.id === assignee) && (
          <option value={assignee}>No longer a member</option>
        )}
      </select>
      <button disabled={draft.saving || deleting || !isChanged(draft)}>{draft.saving ? 'Saving…' : 'Save'}</button>{' '}
      <button type="button" disabled={deleting} onClick={() => void remove()}>
        {deleting ? 'Deleting…' : 'Delete card'}
      </button>
      {draft.saved && !isChanged(draft) && <p role="status">Saved.</p>}
      <FormError message={dateError || draft.error} />
      <FormError message={errors[card.id] ?? ''} />
    </form>
  );
}
