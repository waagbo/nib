import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { BoardDetails, Card, List } from "../../shared/types.js";
import { useResource } from "../useResource.js";
import { dismissError, movesOf, sendMove, subscribe, watch } from "./moveQueue.js";
import { applyMove, type Move } from "./moves.js";

export function useBoard(id: number) {
  const { data, error, reload, change } = useResource<BoardDetails>(`/api/boards/${id}`);
  const moves = useSyncExternalStore(subscribe, () => movesOf(id));

  useEffect(
    () =>
      watch(id, (saved) => {
        if (saved) change((board) => applyMove(board, saved));
        void reload();
      }),
    [id, change, reload],
  );

  const move = useCallback((next: Move, title: string) => sendMove(id, next, title), [id]);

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

  const board = data && moves.pending.reduce(applyMove, data);
  return {
    board,
    error,
    reload,
    move,
    moveError: moves.error,
    dismissMoveError: () => dismissError(id),
    addList,
    addCard,
  };
}
