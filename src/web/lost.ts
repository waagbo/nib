import { useSyncExternalStore } from "react";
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

/** Goes up each time something turns out to be gone. */
export const timesGone = () => boards.keys().reduce((sum, id) => sum + lostOf(id).count, 0);

const elsewhere = (here: Set<number>) => boards.keys().filter((id) => !here.has(id));

/** What was lost for boards that are not among these, which have no screen to say it. */
export function useLostElsewhere(here: Set<number> | undefined) {
  // A string, so that an unchanged answer does not render the screen again.
  const messages = useSyncExternalStore(boards.subscribe, () =>
    JSON.stringify(here ? elsewhere(here).flatMap((id) => lostOf(id).messages) : []),
  );
  return {
    messages: JSON.parse(messages) as string[],
    dismiss: () => here && elsewhere(here).forEach(dismissLost),
  };
}

export function reportGone(boardId: number, message?: string) {
  const { messages, count } = lostOf(boardId);
  boards.update(boardId, { messages: message ? [...messages, message] : messages, count: count + 1 });
}

export function dismissLost(boardId: number) {
  boards.update(boardId, { messages: [] });
}
