import { useEffect, useState } from "react";
import type { Card, User } from "../shared/types.js";
import { api } from "./api.js";
import { BoardLists } from "./BoardLists.js";
import styles from "./board.module.css";
import { CardDialog } from "./CardDialog.js";
import { localToday } from "./CardFace.js";
import { findCard } from "./moves.js";
import { Members } from "./Members.js";
import { useBoard } from "./useBoard.js";
import { AddForm, DeleteButton, focusIfLost, LoadState, RenameForm, useFocusBack, useSubmit } from "./ui.js";

function useToday() {
  const [today, setToday] = useState(localToday);
  useEffect(() => {
    const timer = setInterval(() => setToday(localToday()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return today;
}

export function BoardScreen({ boardId, user, epoch }: { boardId: number; user: User; epoch: number }) {
  const state = useBoard(boardId, epoch);
  const { board, reload, recover, loadError } = state;
  const [renaming, setRenaming] = useState(false);
  const renameButton = useFocusBack(renaming);
  const [showMembers, setShowMembers] = useState(false);
  const [open, setOpen] = useState<Card | null>(null);
  const { error, submit } = useSubmit(recover);
  const today = useToday();

  if (!board) {
    return <main className={styles.screen}><LoadState what="the board" error={loadError} onRetry={reload} /></main>;
  }

  const place = open && findCard(board, open.id);
  // Opening something asks the server again, so that it shows what is there now.
  const openCard = (card: Card) => { setOpen(card); void reload(); };

  return (
    <main className={styles.screen}>
      <div className={styles.toolbar}>
        {renaming ? (
          <RenameForm label="Board name" initial={board.name} onError={recover} onDone={() => setRenaming(false)}
            onSave={async (name) => {
              await api("PATCH", `/api/boards/${board.id}`, { name });
              await reload();
            }} />
        ) : (
          <>
            <h1 tabIndex={-1}>{board.name}</h1>
            <button type="button" ref={renameButton} onClick={() => setRenaming(true)}>Rename board</button>
          </>
        )}
        <button type="button" onClick={() => { setShowMembers(true); void reload(); }}>Members</button>
        {board.ownerId === user.id && (
          <DeleteButton label="Delete board" question={`Delete the board “${board.name}” and everything on it?`}
            onDelete={() => submit(async () => {
              await api("DELETE", `/api/boards/${board.id}`);
              state.leave();
              focusIfLost();
            })} />
        )}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      {board.lists.length === 0 && <p className={styles.empty}>No lists yet. Add your first list below.</p>}
      <BoardLists state={state} today={today} onOpen={openCard}>
        <div className={styles.list}>
          <AddForm label="New list name" button="Add list" onError={recover} onAdd={async (name) => {
            await api("POST", `/api/boards/${board.id}/lists`, { name });
            void reload();
          }} />
        </div>
      </BoardLists>
      {open && (
        <CardDialog key={open.id} opened={open} members={board.members} state={state} onClose={() => setOpen(null)}
          card={place ? board.lists[place.listIndex].cards[place.cardIndex] : undefined} />
      )}
      {showMembers && <Members board={board} user={user} state={state} onClose={() => setShowMembers(false)} />}
    </main>
  );
}
