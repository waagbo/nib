import { arrayMove } from "@dnd-kit/sortable";
import type { List } from "./api";

/** The Lists with one of them moved to this place, and positions to match. */
export function withListAt(lists: List[], listId: number, index: number): List[] {
  const from = lists.findIndex((list) => list.id === listId);
  if (from < 0) return lists;
  return arrayMove(lists, from, index).map((list, position) => ({ ...list, position }));
}
