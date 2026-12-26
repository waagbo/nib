import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { User } from "../shared/types";
import { api } from "./api";
import styles from "./BoardPage.module.css";
import { CardDialog } from "./CardDialog";
import { Columns } from "./Columns";
import { Members } from "./Members";
import { findCard } from "./moves";
import { navigate } from "./nav";
import ui from "./ui.module.css";
import { useBoard } from "./useBoard";

type Props = { id: number; me: User; refresh: number; notify: (message: string) => void };

export function BoardPage({ id, me, refresh, notify }: Props) {
  const [cardId, setCardId] = useState<number>();
  const [showMembers, setShowMembers] = useState(false);
  const [membersError, setMembersError] = useState("");
  const [name, setName] = useState<string>();
  // While the members are open, a message belongs inside that dialog: the page behind it is covered.
  const report = useCallback(
    (message: string) => (showMembers ? setMembersError(message) : notify(message)),
    [showMembers, notify],
  );
  const { board, change } = useBoard(id, refresh, report, notify);

  const card = board && cardId !== undefined ? findCard(board.lists, cardId) : undefined;
  const cardGone = board !== undefined && cardId !== undefined && !card;

  useEffect(() => {
    if (!cardGone) return;
    setCardId(undefined);
    notify("That was already deleted. The board was reloaded.");
  }, [cardGone, notify]);

  if (!board) return <p className={styles.loading}>Loading…</p>;

  const owner = board.ownerId === me.id;

  function rename(event: FormEvent) {
    event.preventDefault();
    setName(undefined);
    void change(() => api("PATCH", `/api/boards/${id}`, { name }));
  }

  function remove() {
    if (!confirm(`Delete the board "${board!.name}" with all its lists and cards? This cannot be undone.`)) return;
    void change(async () => {
      await api("DELETE", `/api/boards/${id}`);
      navigate("/");
    });
  }

  return (
    <>
      <div className={styles.bar}>
        {name === undefined ? (
          <h1 className={styles.name}>{board.name}</h1>
        ) : (
          <form className={ui.row} onSubmit={rename}>
            <input
              aria-label="Name of the board"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onKeyDown={(event) => event.key === "Escape" && setName(undefined)}
              required
              maxLength={100}
              autoFocus
            />
            <button type="submit">Save</button>
          </form>
        )}
        <div className={styles.actions}>
          <button
            onClick={() => {
              setMembersError("");
              setShowMembers(true);
            }}
          >
            Members ({board.members.length})
          </button>
          {owner && <button onClick={() => setName(board.name)}>Rename board</button>}
          {owner && (
            <button className={ui.danger} onClick={remove}>
              Delete board
            </button>
          )}
        </div>
      </div>
      <Columns board={board} change={change} onOpen={setCardId} />
      {card && (
        <CardDialog
          key={card.id}
          card={card}
          members={board.members}
          change={change}
          onClose={() => setCardId(undefined)}
        />
      )}
      {showMembers && (
        <Members
          board={board}
          me={me}
          change={(request, preview) => {
            setMembersError("");
            return change(request, preview);
          }}
          notice={membersError}
          onClose={() => setShowMembers(false)}
        />
      )}
    </>
  );
}
