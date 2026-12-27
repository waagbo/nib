import type { Board, BoardContents, Card, List, User } from '../shared/api.js';
import { RequestFailed, request } from './api.js';
import { Resource, resourceAt } from './resource.js';
import { navigate } from './router.js';
import { Store, storesByKey } from './store.js';

export interface Move {
  cardId: string;
  listId: string;
  position: number;
}

/** The board as it looks after the move, the same way the server does it. */
export function applyMove<B extends Pick<BoardContents, 'lists'>>(board: B, { cardId, listId, position }: Move): B {
  const card = listOf(board, cardId)?.cards.find((candidate) => candidate.id === cardId);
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

/** The board with the list at this place, and the others making room. */
export function applyListMove<B extends Pick<BoardContents, 'lists'>>(board: B, listId: string, position: number): B {
  const list = board.lists.find((each) => each.id === listId);
  if (!list) return board;
  const lists = board.lists.filter((each) => each !== list);
  lists.splice(position, 0, list);
  return { ...board, lists: lists.map((each, index) => ({ ...each, position: index })) };
}

const withoutList = (board: BoardContents, listId: string): BoardContents => ({
  ...board,
  lists: board.lists.filter((list) => list.id !== listId).map((list, position) => ({ ...list, position })),
});

/** What to say about a deletion that did not succeed, or nothing when the thing is gone anyway. */
const notDeleted = (name: string) => (failure: RequestFailed) => {
  // Not found: someone has deleted it already, this user's earlier try perhaps.
  if (failure.status === 404) return undefined;
  if (failure.needsLogin) return `“${name}” was not deleted, because you were not logged in. Try again.`;
  return failure.refused
    ? `Could not delete “${name}”. ${failure.message}`
    : `Could not confirm that “${name}” was deleted. ${failure.message}`;
};

/** Drops the errors about what is no longer there, except those in `keep`. */
function prune(store: Store<{ errors: Record<string, string> }>, there: { id: string }[], keep: string[] = []) {
  const { errors } = store.get();
  const kept = Object.entries(errors).filter(([id]) => keep.includes(id) || there.some((each) => each.id === id));
  if (kept.length < Object.keys(errors).length) store.set({ errors: Object.fromEntries(kept) });
}

/**
 * Moves show at once and are sent one at a time, in the order made. When one fails, it and those
 * made after it are undone.
 */
/** Removals of one kind: those under way, and why one did not succeed. */
export interface Removals {
  pending: string[];
  errors: Record<string, string>;
  /** Those that may have been done all the same: said even when what was removed is gone. */
  unconfirmed: string[];
}

/** The list that holds the card. */
export const listOf = <L extends { cards: Card[] }>(board: { lists: L[] }, cardId: string) =>
  board.lists.find((list) => list.cards.some((card) => card.id === cardId));

export class BoardStore {
  readonly contents: Resource<BoardContents>;
  readonly moves = new Store<{ unsaved: Move[]; error: string }>({ unsaved: [], error: '' });
  readonly removals = new Store<Removals>({ pending: [], errors: {}, unconfirmed: [] });
  /** The card whose window is open, and the list it was on when opened. */
  readonly openCard = new Store<{ cardId?: string; openedOnListId?: string }>({});
  readonly deletions = new Store<Removals>({ pending: [], errors: {}, unconfirmed: [] });
  readonly listDeletions = new Store<Removals>({ pending: [], errors: {}, unconfirmed: [] });
  /** Keyed by the id of the board. */
  readonly boardDeletion = new Store<Removals>({ pending: [], errors: {}, unconfirmed: [] });
  /** The list whose new place is on its way to the server, shown there already. */
  readonly reorder = new Store<{ pending?: { listId: string; position: number }; error: string }>({ error: '' });
  /** The name of every list this tab has seen, to speak of those that are gone. */
  readonly knownLists = new Map<string, string>();
  private readonly path: string;
  private forgotten = false;
  private removing = new Set<Promise<unknown>>();
  /** Moves that failed, or were given up because an earlier one did. */
  private lost = new WeakSet<Move>();

  constructor(readonly id: string) {
    this.path = `/api/boards/${encodeURIComponent(id)}`;
    this.contents = new Resource<BoardContents>(this.path);
    // An error about someone or something that turns out to be gone has nothing left to say.
    this.contents.subscribe(() => {
      const { data } = this.contents.get();
      if (!data) return;
      for (const list of data.lists) this.knownLists.set(list.id, list.name);
      prune(this.listDeletions, data.lists, this.listDeletions.get().unconfirmed);
      prune(this.removals, data.members, this.removals.get().unconfirmed);
      prune(this.deletions, data.lists.flatMap((list) => list.cards));
    });
  }

  /** Deletes the card. True when it is gone. */
  deleteCard(cardId: string, title: string) {
    return this.removeAfterSaves(
      this.deletions,
      cardId,
      () =>
        this.contents.change('DELETE', `/api/cards/${cardId}`, undefined, (board) => ({
          ...board,
          lists: board.lists.map((list) => ({
            ...list,
            cards: list.cards.filter((card) => card.id !== cardId).map((card, position) => ({ ...card, position })),
          })),
        })),
      notDeleted(title),
    );
  }

  /**
   * Deletes the list and its cards. True when it is gone. Not when a card move made before could not
   * be saved: that card may be back on the list, and would go with it.
   */
  deleteList(listId: string, name: string) {
    const moves = this.movesInOrOut(listId);
    return this.removeAfterSaves(
      this.listDeletions,
      listId,
      () =>
        this.contents.change('DELETE', `/api/lists/${listId}`, undefined, (board) => withoutList(board, listId)),
      (failure) => {
        if (failure.status === 404) this.contents.update((board) => withoutList(board, listId));
        return notDeleted(name)(failure);
      },
      () =>
        moves.some((move) => this.lost.has(move))
          ? `“${name}” was not deleted, because a card could not be moved first. Check the cards and try again.`
          : undefined,
    );
  }

  /**
   * The moves not yet answered that take a card into the list or out of it. When one fails, the
   * later ones are undone with it, so those count too.
   */
  private movesInOrOut(listId: string) {
    let board = this.contents.get().data;
    return this.moves.get().unsaved.filter((move) => {
      const from = board && listOf(board, move.cardId)?.id;
      board = board && applyMove(board, move);
      return from !== move.listId && (from === listId || move.listId === listId);
    });
  }

  /** Deletes the board. When it is gone, a user still on it lands on My boards. */
  async deleteBoard(name: string) {
    const gone = await this.removeAfterSaves(
      this.boardDeletion,
      this.id,
      () => this.contents.change('DELETE', this.path, undefined, (board) => board),
      notDeleted(name),
    );
    if (!gone) return;
    resourceAt<Board[]>('/api/boards').update((all) => all.filter((board) => board.id !== this.id));
    if (window.location.pathname === `/boards/${this.id}`) navigate('/');
    this.contents.drop(new RequestFailed(404, 'Board not found.'));
  }

  /** Shows the list at its new place at once, and puts it back if the server does not take it. */
  async moveList(listId: string, name: string, position: number) {
    // One at a time, so that they arrive in the order made.
    if (this.reorder.get().pending) return;
    this.reorder.set({ pending: { listId, position }, error: '' });
    let error = '';
    try {
      await this.contents.change<List>('PATCH', `/api/lists/${listId}`, { position }, (board, answer) =>
        applyListMove(board, listId, answer.position),
      );
    } catch (caught) {
      const failure = caught as RequestFailed;
      error = failure.needsLogin
        ? `The list “${name}” was not moved, because you were not logged in. Try again.`
        : `The list “${name}” could not be moved. ${failure.message}`;
    }
    this.reorder.set({ pending: undefined, error });
  }

  removeMember(member: User) {
    return this.removeAfterSaves(
      this.removals,
      member.id,
      () =>
        this.contents.change('DELETE', `${this.path}/members/${member.id}`, undefined, (board) => ({
          ...board,
          members: board.members.filter((each) => each.id !== member.id),
        })),
      (failure) => {
        if (failure.needsLogin) return `${member.name} was not removed, because you were not logged in. Try again.`;
        return failure.refused
          ? `Could not remove ${member.name}. ${failure.message}`
          : `Could not confirm that ${member.name} was removed. ${failure.message}`;
      },
    );
  }

  /**
   * Sends a removal, once what this screen is saving at the time of asking has been answered. True
   * when it succeeded. `explain` gives the error to show, or nothing when the failure is as good.
   * `refuse` gives a reason not to send it after all.
   */
  private removeAfterSaves(
    store: Store<Removals>,
    id: string,
    send: () => Promise<void>,
    explain: (failure: RequestFailed) => string | undefined,
    refuse?: () => string | undefined,
  ): Promise<boolean> {
    const { pending, errors } = store.get();
    if (pending.includes(id)) return Promise.resolve(false);
    const { [id]: _earlier, ...others } = errors;
    const unconfirmed = store.get().unconfirmed.filter((each) => each !== id);
    store.set({ pending: [...pending, id], errors: others, unconfirmed });
    const saves = this.pendingSaves();
    const removal = (async () => {
      await saves;
      // Logged out while waiting: the removal is not for whoever comes next.
      if (this.forgotten) return false;
      let message = refuse?.();
      if (message === undefined) {
        try {
          await send();
        } catch (error) {
          const failure = error as RequestFailed;
          message = explain(failure);
          // Before the message, so that a reload finding it gone leaves the message alone.
          if (message !== undefined && !failure.refused) {
            store.set({ unconfirmed: [...store.get().unconfirmed, id] });
          }
        }
      }
      if (this.forgotten) return false;
      store.set({ pending: store.get().pending.filter((each) => each !== id) });
      if (message === undefined) return true;
      store.set({ errors: { ...store.get().errors, [id]: message } });
      return false;
    })();
    this.removing.add(removal);
    void removal.finally(() => this.removing.delete(removal));
    return removal;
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
    return Promise.all([moved(), this.contents.pending(), Promise.allSettled(this.removing)]);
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
        for (const move of this.moves.get().unsaved) this.lost.add(move);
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
        board.deletions.get().pending.length > 0 ||
        board.listDeletions.get().pending.length > 0 ||
        board.boardDeletion.get().pending.length > 0 ||
        !!board.reorder.get().pending,
    );
