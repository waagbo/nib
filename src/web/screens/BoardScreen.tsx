import { useEffect, useRef } from "react";
import { AddForm } from "../AddForm.js";
import { hasTyped } from "../drafts.js";
import { RenamableTitle } from "../RenamableTitle.js";
import { memberLabel } from "../memberLabel.js";
import { Link } from "../router.js";
import { Failed, Loading, Notice } from "../status.js";
import { CardWindow } from "./CardWindow.js";
import { Members } from "./Members.js";
import { Lists } from "./Lists.js";
import { scopeOf } from "./changeQueue.js";
import type { Change } from "./changes.js";
import { useBoard } from "./useBoard.js";

export function BoardScreen({ id, userId }: { id: number; userId: number }) {
  const state = useBoard(id);
  const { board, error, reload, send, pending, changeError, lost, openId } = state;
  const cardOpen = openId !== undefined;
  const deletingCard = pending.some((change) => change.kind === "deleteCard" && change.cardId === openId);
  const deleting = pending.some((change) => change.kind === "deleteBoard");
  const deletingList = pending.some((change) => change.kind === "deleteList");
  const boardScope = { boardId: id, what: "The board" };

  /** Asks first, then queues the deletion behind what is still being saved. */
  function remove(change: Change, question: string) {
    const warning = hasTyped(scopeOf(id, change)) ? " Text you typed there will be lost too." : "";
    if (confirm(`${question} This cannot be undone.${warning}`)) send(change);
  }

  // Back to where the card was opened from.
  const wasOpen = useRef(openId);
  useEffect(() => {
    if (openId === undefined && wasOpen.current !== undefined) {
      document.querySelector<HTMLElement>(`[data-open-card="${wasOpen.current}"]`)?.focus();
    }
    wasOpen.current = openId;
  }, [openId]);

  const cardWindow = (
    <CardWindow
      boardId={id}
      members={board?.members ?? []}
      shut={error?.status === 404}
      deleting={deletingCard}
      onDelete={send}
    />
  );

  const messages = (
    <>
      {changeError && <Notice messages={[changeError]} onDismiss={state.dismissChangeError} />}
      {lost.length > 0 && <Notice messages={lost} onDismiss={state.dismissLost} />}
    </>
  );

  if (error?.status === 404) {
    return (
      <main>
        <p role="alert">Board not found.</p>
        <p>It may have been deleted, or you are not a member of it.</p>
        {messages}
        <Link to="/">Back to my boards</Link>
        {cardWindow}
      </main>
    );
  }

  return (
    <main className="board">
      {deleting && <p role="status">Deleting…</p>}
      {error && <Failed message={error.message} onRetry={() => void reload()} />}
      {messages}
      {!board && !error && <Loading />}
      {/* The card window lies over the board, which takes nothing meanwhile. */}
      <div className="board-area">
        <div className="fill" inert={cardOpen}>
          {board && (
            <div inert={deleting}>
              <RenamableTitle
                heading="h1"
                kind="board"
                name={board.name}
                path={`/api/boards/${id}`}
                scope={boardScope}
                allowed={board.ownerId === userId}
                onSaved={state.renameBoard}
                onUnsure={reload}
              >
                <button
                  aria-label="Delete board"
                  onClick={() => remove({ kind: "deleteBoard", name: board.name }, `Delete the board "${board.name}" with all its lists and cards?`)}
                >
                  Delete
                </button>
              </RenamableTitle>
            </div>
          )}
          {board && (
            <div className="fill" inert={deleting}>
              <Members
                boardId={id}
                members={board.members}
                ownerId={board.ownerId}
                owned={board.ownerId === userId}
                removing={pending.flatMap((change) => (change.kind === "removeMember" ? [change.userId] : []))}
                onInvited={state.addMember}
                onRemove={(member) => {
                  const { id: memberId, name, email } = member;
                  if (confirm(`Remove ${name} (${email}) from this board? Their cards on it become unassigned.`)) {
                    send({ kind: "removeMember", userId: memberId, name: memberLabel(member, board.members) });
                  }
                }}
                onUnsure={reload}
              />
              {deletingList && <p role="status">Lists cannot be moved while one is being deleted.</p>}
              {board.lists.length === 0 && <p>No lists yet. Add one, such as "To do".</p>}
              <div className="lists">
                <div className="track">
                  <Lists
                    boardId={id}
                    lists={board.lists}
                    members={board.members}
                    pending={pending}
                    onChange={send}
                    onDelete={(list) =>
                      remove({ kind: "deleteList", listId: list.id, name: list.name }, `Delete the list "${list.name}" and its cards?`)
                    }
                    onRenamed={state.renameList}
                    onCardAdded={state.addCard}
                    onUnsure={reload}
                  />
                  <div className="new-list">
                    <AddForm
                      label="New list name"
                      placeholder="New list"
                      button="Add list"
                      path={`/api/boards/${id}/lists`}
                      field="name"
                      scope={boardScope}
                      onSaved={state.addList}
                      onUnsure={reload}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
        {cardWindow}
      </div>
    </main>
  );
}
