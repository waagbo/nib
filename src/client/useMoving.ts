import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { BoardDetail } from "../shared/types.js";
import { api, LoginEnded, messageOf, statusOf } from "./api.js";
import { findCard, withCardAt, withListAt } from "./moves.js";
import { notify } from "./notices.js";
import type { BoardState } from "./useBoard.js";

export interface Item { kind: "card" | "list"; id: number }
export const keyOf = (item: Item) => `${item.kind}-${item.id}`;

/** Where the item is, in the terms of the request that puts it there. */
function placeOf(board: BoardDetail, item: Item) {
  if (item.kind === "list") return { position: board.lists.findIndex((list) => list.id === item.id) };
  const place = findCard(board, item.id);
  return place && { listId: board.lists[place.listIndex].id, position: place.cardIndex };
}

function describe(board: BoardDetail, item: Item) {
  if (item.kind === "list") {
    const index = board.lists.findIndex((list) => list.id === item.id);
    return `List ${board.lists[index]?.name}, position ${index + 1} of ${board.lists.length}`;
  }
  const place = findCard(board, item.id)!;
  const list = board.lists[place.listIndex];
  return `Card ${list.cards[place.cardIndex].title}, list ${list.name}, position ${place.cardIndex + 1} of ${list.cards.length}`;
}

function step(board: BoardDetail, item: Item, key: string): BoardDetail {
  const across = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : 0;
  const down = key === "ArrowUp" ? -1 : key === "ArrowDown" ? 1 : 0;
  if (item.kind === "list") {
    const index = board.lists.findIndex((list) => list.id === item.id);
    const next = index + across;
    return across && board.lists[next] ? withListAt(board, item.id, next) : board;
  }
  const place = findCard(board, item.id);
  if (!place) return board;
  const list = board.lists[place.listIndex + across];
  if (!list) return board;
  return withCardAt(board, item.id, list.id, Math.max(0, place.cardIndex + down));
}

/**
 * Moves of cards and lists. A move shows at once; the request follows, one move
 * after the other, and if it fails the item goes back.
 */
export function useMoving({ latest, setBoard, reload, recover, holds }: BoardState) {
  const queue = useRef(Promise.resolve());
  const origin = useRef<BoardDetail>(undefined);
  const [grabbed, setGrabbed] = useState<Item | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const refocus = useRef<string | null>(null);

  /** Ends a move that began at `begin`: the board on screen is where it should end. */
  const finish = useCallback((item: Item) => {
    const before = origin.current;
    if (!before) return;
    origin.current = undefined;
    const after = latest.current!;
    const target = placeOf(after, item);
    if (!target || JSON.stringify(target) === JSON.stringify(placeOf(before, item))) {
      holds.current--;
      void reload();
      return;
    }
    queue.current = queue.current.then(async () => {
      try {
        if (item.kind === "card") await api("POST", `/api/cards/${item.id}/move`, target);
        else await api("PATCH", `/api/lists/${item.id}`, target);
        holds.current--;
        if (holds.current === 0) await reload();
      } catch (error) {
        holds.current--;
        setBoard(before);
        if (error instanceof LoginEnded) return;
        if (statusOf(error) === 404) return recover(error);
        notify(`The ${item.kind} was not moved. ${messageOf(error)}`);
        await reload();
      }
    });
  }, [holds, latest, recover, reload, setBoard]);

  const begin = useCallback(() => {
    origin.current = latest.current;
    holds.current++;
  }, [holds, latest]);

  const cancel = useCallback(() => {
    if (!origin.current) return;
    setBoard(origin.current);
    origin.current = undefined;
    holds.current--;
    void reload();
  }, [holds, reload, setBoard]);

  const drop = (item: Item) => {
    setGrabbed(null);
    setAnnouncement(`Dropped. ${describe(latest.current!, item)}.`);
    refocus.current = keyOf(item);
    finish(item);
  };

  const putBack = () => {
    setGrabbed(null);
    setAnnouncement("Put back.");
    if (grabbed) refocus.current = keyOf(grabbed);
    cancel();
  };

  // Moving an element in the page can take the focus from it.
  useLayoutEffect(() => {
    const key = grabbed ? keyOf(grabbed) : refocus.current;
    refocus.current = null;
    if (key) document.querySelector<HTMLElement>(`[data-move="${key}"]`)?.focus();
  });

  useEffect(() => {
    if (!grabbed) return;
    const elsewhere = (event: PointerEvent) => {
      if (!(event.target as Element).closest(`[data-move="${keyOf(grabbed)}"]`)) putBack();
    };
    document.addEventListener("pointerdown", elsewhere, true);
    return () => document.removeEventListener("pointerdown", elsewhere, true);
  });

  /** The props of the button that moves an item with the keyboard. */
  const handle = (item: Item) => {
    const mine = grabbed !== null && keyOf(grabbed) === keyOf(item);
    return {
      "data-move": keyOf(item),
      "aria-pressed": mine,
      onClick() {
        if (mine) return drop(item);
        if (grabbed) putBack();
        begin();
        setGrabbed(item);
        setAnnouncement(
          `Picked up. ${describe(latest.current!, item)}. Arrow keys move, Enter drops, Escape puts back.`);
      },
      onKeyDown(event: KeyboardEvent) {
        if (!mine) return;
        if (event.key === "Escape") {
          event.preventDefault();
          putBack();
        } else if (event.key === "Tab") {
          drop(item);
        } else if (event.key.startsWith("Arrow")) {
          event.preventDefault();
          const next = step(latest.current!, item, event.key);
          setBoard(next);
          setAnnouncement(describe(next, item));
        }
      },
      onBlur(event: { relatedTarget: unknown }) {
        if (mine && event.relatedTarget) putBack();
      },
    };
  };

  return { begin, finish, cancel, handle, announcement };
}

export type Moving = ReturnType<typeof useMoving>;
