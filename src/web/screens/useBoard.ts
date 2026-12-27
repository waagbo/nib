import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import type { Board, BoardDetails, Card, List, User } from "../../shared/types.js";
import * as cardDrafts from "../cardDrafts.js";
import { loseGone } from "../drafts.js";
import { dismissLost, lostOf, subscribe as subscribeLost } from "../lost.js";
import { navigate } from "../router.js";
import { useResource } from "../useResource.js";
import { dismissError, changesOf, sendChange, subscribe, watch } from "./changeQueue.js";
import { applyPending, applySaved, type Change } from "./changes.js";

export function useBoard(id: number) {
  const { data, error, reload, change } = useResource<BoardDetails>(`/api/boards/${id}`);
  const changes = useSyncExternalStore(subscribe, () => changesOf(id));
  const lost = useSyncExternalStore(subscribeLost, () => lostOf(id));

  useEffect(
    () =>
      watch(id, (saved) => {
        if (saved?.kind === "deleteBoard") return navigate("/");
        if (saved) change((board) => applySaved(board, saved));
        void reload();
      }),
    [id, change, reload],
  );

  const editing = useSyncExternalStore(cardDrafts.subscribe, () => cardDrafts.editingOf(id));
  useEffect(
    () =>
      cardDrafts.watchCard(id, (saved) => {
        if (saved) {
          change((board) => ({
            ...board,
            lists: board.lists.map((list) => ({
              ...list,
              cards: list.cards.map((card) =>
                card.id === saved.id ? { ...saved, listId: card.listId, position: card.position } : card,
              ),
            })),
          }));
        }
        void reload();
      }),
    [id, change, reload],
  );
  useEffect(() => () => cardDrafts.closeIfClean(id), [id]);

  // Something turned out to be gone: show what there is now.
  const seen = useRef(lost.count);
  useEffect(() => {
    if (lost.count === seen.current) return;
    seen.current = lost.count;
    void reload();
  }, [lost.count, reload]);

  const gone = error?.status === 404;
  useEffect(() => {
    if (gone) return loseGone((scope) => scope.boardId === id);
    if (!data) return;
    const lists = new Set(data.lists.map((list) => list.id));
    loseGone((scope) => scope.boardId === id && scope.listId !== undefined && !lists.has(scope.listId));
  }, [id, data, gone]);

  // The open card follows the board, which may no longer have it.
  const openId = editing.card?.id;
  useEffect(() => {
    if (openId === undefined) return;
    if (gone) return cardDrafts.follow(id, openId, undefined);
    if (data) cardDrafts.follow(id, openId, data.lists.flatMap((list) => list.cards).find((card) => card.id === openId));
  }, [id, data, gone, openId]);

  const send = useCallback((next: Change) => sendChange(id, next), [id]);

  const renameBoard = useCallback(
    (saved: Board) => {
      change((board) => ({ ...board, name: saved.name }));
      void reload();
    },
    [change, reload],
  );

  const addMember = useCallback(
    (user: User) => {
      change((board) => ({
        ...board,
        members: [...board.members.filter((m) => m.id !== user.id), user].sort((a, b) => a.id - b.id),
      }));
      void reload();
    },
    [change, reload],
  );

  const addList = useCallback(
    (list: List) => {
      change((board) => ({
        ...board,
        lists: [...board.lists.filter((l) => l.id !== list.id), { ...list, cards: [] }],
      }));
      void reload();
    },
    [change, reload],
  );

  const renameList = useCallback(
    (saved: List) => {
      change((board) => ({
        ...board,
        lists: board.lists.map((list) => (list.id === saved.id ? { ...list, name: saved.name } : list)),
      }));
      void reload();
    },
    [change, reload],
  );

  const addCard = useCallback(
    (card: Card) => {
      change((board) => ({
        ...board,
        lists: board.lists.map((list) =>
          list.id === card.listId ? { ...list, cards: [...list.cards.filter((c) => c.id !== card.id), card] } : list,
        ),
      }));
      void reload();
    },
    [change, reload],
  );

  return {
    board: data && changes.pending.reduce(applyPending, data),
    error,
    reload,
    send,
    pending: changes.pending,
    changeError: changes.error,
    dismissChangeError: () => dismissError(id),
    lost: lost.messages,
    dismissLost: () => dismissLost(id),
    renameBoard,
    addMember,
    addList,
    renameList,
    addCard,
    openId,
  };
}
