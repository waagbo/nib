import type { BoardContents, Card } from '../shared/api.js';
import { RequestFailed, request } from './api.js';
import { Resource } from './resource.js';
import { Store, storesByKey } from './store.js';

export interface Move {
  cardId: string;
  listId: string;
  position: number;
}

/** The board as it looks after the move, the same way the server does it. */
export function applyMove<B extends Pick<BoardContents, 'lists'>>(board: B, { cardId, listId, position }: Move): B {
  const card = board.lists.flatMap((list) => list.cards).find((candidate) => candidate.id === cardId);
  if (!card || !board.lists.some((list) => list.id === listId)) return board;
  return {
    ...board,
    lists: board.lists.map((list) => {
      const cards: Card[] = list.cards.filter((candidate) => candidate.id !== cardId);
      if (list.id === listId) cards.splice(position, 0, { ...card, listId });
      return { ...list, cards: cards.map((each, index) => ({ ...each, position: index })) };
    }),
  };
}

/**
 * Moves show at once and are sent one at a time, in the order made. When one fails, it and those
 * made after it are undone.
 */
export class BoardStore {
  readonly contents: Resource<BoardContents>;
  readonly moves = new Store<{ unsaved: Move[]; error: string }>({ unsaved: [], error: '' });
  private forgotten = false;

  constructor(id: string) {
    this.contents = new Resource<BoardContents>(`/api/boards/${encodeURIComponent(id)}`);
  }

  move(move: Move) {
    const { unsaved } = this.moves.get();
    this.moves.set({ unsaved: [...unsaved, move], error: '' });
    if (unsaved.length === 0) void this.send();
  }

  /** Moves not yet sent are given up, so that none is sent for whoever logs in next. */
  forget() {
    this.forgotten = true;
    this.moves.set({ unsaved: [], error: '' });
  }

  private async send() {
    let next: Move | undefined;
    while ((next = this.moves.get().unsaved[0])) {
      const { cardId, listId, position } = next;
      try {
        await request('POST', `/api/cards/${cardId}/move`, { listId, position });
      } catch (error) {
        if (this.forgotten) return;
        const reason = (error as RequestFailed).message;
        this.moves.set({ unsaved: [], error: `The card could not be moved. ${reason}` });
        // An unanswered move may have happened, so ask what is true.
        void this.contents.load();
        return;
      }
      this.contents.update((board) => applyMove(board, { cardId, listId, position }));
      this.moves.set({ unsaved: this.moves.get().unsaved.slice(1) });
    }
  }
}

export const boardStores = storesByKey(
  (id) => new BoardStore(id),
  (board) => board.forget(),
);

export const hasUnsavedMoves = () => boardStores.all().some((board) => board.moves.get().unsaved.length > 0);
