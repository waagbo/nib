import type { BoardContents, Card, User } from '../shared/api.js';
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

/** Drops the errors about what is no longer there. */
function prune(store: Store<{ errors: Record<string, string> }>, there: { id: string }[]) {
  const { errors } = store.get();
  const kept = Object.entries(errors).filter(([id]) => there.some((each) => each.id === id));
  if (kept.length < Object.keys(errors).length) store.set({ errors: Object.fromEntries(kept) });
}

/**
 * Moves show at once and are sent one at a time, in the order made. When one fails, it and those
 * made after it are undone.
 */
export class BoardStore {
  readonly contents: Resource<BoardContents>;
  readonly moves = new Store<{ unsaved: Move[]; error: string }>({ unsaved: [], error: '' });
  /** Removals of members: those under way, and why one did not succeed. */
  readonly removals = new Store<{ pending: string[]; errors: Record<string, string> }>({ pending: [], errors: {} });
  /** The card window: which card is open, and on which list it was when opened. */
  readonly window = new Store<{ cardId?: string; listId?: string }>({});
  /** Deletions of cards: those under way, and why one did not succeed. */
  readonly deletions = new Store<{ pending: string[]; errors: Record<string, string> }>({ pending: [], errors: {} });
  private readonly path: string;
  private forgotten = false;

  constructor(readonly id: string) {
    this.path = `/api/boards/${encodeURIComponent(id)}`;
    this.contents = new Resource<BoardContents>(this.path);
    // An error about someone or something that turns out to be gone has nothing left to say.
    this.contents.subscribe(() => {
      const { data } = this.contents.get();
      if (!data) return;
      prune(this.removals, data.members);
      prune(this.deletions, data.lists.flatMap((list) => list.cards));
    });
  }

  /** Deletes the card, once what this screen is saving at the time of asking has been answered. */
  async deleteCard(cardId: string, title: string): Promise<boolean> {
    const { pending, errors } = this.deletions.get();
    if (pending.includes(cardId)) return false;
    const { [cardId]: _earlier, ...others } = errors;
    this.deletions.set({ pending: [...pending, cardId], errors: others });
    await this.pendingSaves();
    // Logged out while waiting: the deletion is not for whoever comes next.
    if (this.forgotten) return false;
    let failure: RequestFailed | undefined;
    try {
      await this.contents.change('DELETE', `/api/cards/${cardId}`, undefined, (board) => ({
        ...board,
        lists: board.lists.map((list) => ({
          ...list,
          cards: list.cards.filter((card) => card.id !== cardId).map((card, position) => ({ ...card, position })),
        })),
      }));
    } catch (error) {
      failure = error as RequestFailed;
    }
    if (this.forgotten) return false;
    this.deletions.set({ pending: this.deletions.get().pending.filter((id) => id !== cardId) });
    // Not found: someone has deleted it already, this user's earlier try perhaps.
    if (!failure || failure.status === 404) return true;
    const message = failure.needsLogin
      ? `“${title}” was not deleted, because you were not logged in. Try again.`
      : `Could not delete “${title}”. ${failure.message}`;
    this.deletions.set({ errors: { ...this.deletions.get().errors, [cardId]: message } });
    return false;
  }

  /** Removes the member, once what this screen is saving at the time of asking has been answered. */
  async removeMember(member: User) {
    const { pending, errors } = this.removals.get();
    if (pending.includes(member.id)) return;
    const { [member.id]: _earlier, ...others } = errors;
    this.removals.set({ pending: [...pending, member.id], errors: others });
    await this.pendingSaves();
    // Logged out while waiting: the removal is not for whoever comes next.
    if (this.forgotten) return;
    let failure: RequestFailed | undefined;
    try {
      await this.contents.change('DELETE', `${this.path}/members/${member.id}`, undefined, (board) => ({
        ...board,
        members: board.members.filter((each) => each.id !== member.id),
      }));
    } catch (error) {
      failure = error as RequestFailed;
    }
    if (this.forgotten) return;
    this.removals.set({ pending: this.removals.get().pending.filter((id) => id !== member.id) });
    if (!failure) return;
    const message = failure.needsLogin
      ? `${member.name} was not removed, because you were not logged in. Try again.`
      : `Could not remove ${member.name}. ${failure.message}`;
    this.removals.set({ errors: { ...this.removals.get().errors, [member.id]: message } });
  }

  /**
   * Resolves when the moves and other changes under way now have been answered. Those made later are
   * not waited for.
   */
  private pendingSaves() {
    // Moves are sent in order, so the last one is answered after the others.
    const last = this.moves.get().unsaved.at(-1);
    const moved = async () => {
      while (last && this.moves.get().unsaved.includes(last)) {
        await new Promise<void>((resolve) => {
          const stop = this.moves.subscribe(() => {
            stop();
            resolve();
          });
        });
      }
    };
    return Promise.all([moved(), this.contents.pending()]);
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

/** Whether a move, a removal or a deletion is still on its way. */
export const hasUnsavedChanges = () =>
  boardStores
    .all()
    .some(
      (board) =>
        board.moves.get().unsaved.length > 0 ||
        board.removals.get().pending.length > 0 ||
        board.deletions.get().pending.length > 0,
    );
