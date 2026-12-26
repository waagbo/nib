import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import type { BoardDetail } from "../shared/types.js";
import { api, LoginEnded, messageOf, statusOf } from "./api.js";
import { findCard, withCardAt, withListAt } from "./moves.js";
import { notify } from "./notices.js";
import type { BoardState } from "./useBoard.js";

export interface Item { kind: "card" | "list"; id: number }
export const keyOf = (item: Item) => `${item.kind}-${item.id}`;

type Target = { position: number; listId?: number };
interface Move { item: Item; target: Target }

const applied = (board: BoardDetail, { item, target }: Move) =>
  item.kind === "list"
    ? withListAt(board, item.id, target.position)
    : withCardAt(board, item.id, target.listId!, target.position);

/** Where the item is, in the terms of the request that puts it there. */
function placeOf(board: BoardDetail, item: Item): Target | null {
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
  /** The board as the server holds it, and the moves that it has yet to answer. */
  const confirmed = useRef<BoardDetail>(undefined);
  const pending = useRef<Move[]>([]);
  /** Whether an item is being moved right now. */
  const moving = useRef(false);
  const [grabbed, setGrabbed] = useState<Item | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const refocus = useRef<string | null>(null);

  /** The board to show when nothing is being moved. */
  const expected = useCallback(() => pending.current.reduce(applied, confirmed.current!), []);

  /** Ends a move that began at `begin`: the board on screen is where it should end. */
  const finish = useCallback((item: Item) => {
    if (!moving.current) return;
    moving.current = false;
    const target = placeOf(latest.current!, item);
    if (!target || JSON.stringify(target) === JSON.stringify(placeOf(expected(), item))) {
      holds.current--;
      void reload();
      return;
    }
    const move = { item, target };
    pending.current.push(move);
    queue.current = queue.current.then(async () => {
      try {
        if (item.kind === "card") await api("POST", `/api/cards/${item.id}/move`, target);
        else await api("PATCH", `/api/lists/${item.id}`, target);
        confirmed.current = applied(confirmed.current!, move);
        pending.current.shift();
        holds.current--;
        if (holds.current === 0) await reload();
      } catch (error) {
        pending.current.shift();
        holds.current--;
        // This item goes back; the moves still on their way stay as shown.
        setBoard(expected());
        if (error instanceof LoginEnded) return;
        if (statusOf(error) === 404) return recover(error);
        notify(`The ${item.kind} was not moved. ${messageOf(error)}`);
        await reload();
      }
    });
  }, [expected, holds, latest, recover, reload, setBoard]);

  const begin = useCallback(() => {
    if (holds.current === 0) confirmed.current = latest.current;
    moving.current = true;
    holds.current++;
  }, [holds, latest]);

  const cancel = useCallback(() => {
    if (!moving.current) return;
    moving.current = false;
    setBoard(expected());
    holds.current--;
    void reload();
  }, [expected, holds, reload, setBoard]);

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
