import { createKeyedStore } from "./keyedStore.js";
import { holdUnsaved } from "./unsaved.js";

/** What could not be saved because it was for a board or list that is gone. */
interface Lost {
  messages: string[];
  /** Goes up each time something turns out to be gone, so that the screen reloads. */
  count: number;
}

const boards = createKeyedStore<number, Lost>({ messages: [], count: 0 });

// Nothing here is unsaved work, but it is not for another user to see.
holdUnsaved({ has: () => false, drop: boards.clear });

export const { subscribe } = boards;
export const lostOf = boards.get;
export const lostBoards = boards.keys;

export function reportGone(boardId: number, message?: string) {
  const { messages, count } = lostOf(boardId);
  boards.update(boardId, { messages: message ? [...messages, message] : messages, count: count + 1 });
}

export function dismissLost(boardId: number) {
  boards.update(boardId, { messages: [] });
}
