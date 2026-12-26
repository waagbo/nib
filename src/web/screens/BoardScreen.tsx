import { KeyboardSensor, PointerActivationConstraints, PointerSensor } from '@dnd-kit/dom';
import { move } from '@dnd-kit/helpers';
import { DragDropProvider } from '@dnd-kit/react';
import { useRef, useState } from 'react';
import type { BoardDetails, Card } from '../../shared/api';
import { AddForm } from '../AddForm';
import { navigate } from '../router';
import { useToday } from '../useToday';
import { BoardList } from './BoardList';
import { BoardTitle } from './BoardTitle';
import { CardDialog } from './CardDialog';
import { Members } from './Members';
import styles from './BoardScreen.module.css';
import { useBoard } from './useBoard';

/** The card ids of each list, in order: the shape drag and drop works on. */
type Order = Record<string, string[]>;

const usual = PointerSensor.defaults.activationConstraints;

/**
 * A tap, a click or Enter opens a card, so picking one up takes something else: a finger held on
 * it, a mouse that moves (however long the button was down first), or the space bar. Enter still
 * puts a picked up card down.
 */
const sensors = [
  PointerSensor.configure({
    activationConstraints(event, source) {
      if (event.pointerType === 'mouse') return [new PointerActivationConstraints.Distance({ value: 5 })];
      return typeof usual === 'function' ? usual(event, source) : usual;
    },
  }),
  KeyboardSensor.configure({ keyboardCodes: { ...KeyboardSensor.defaults.keyboardCodes, start: ['Space'] } }),
];

const orderOf = (board: BoardDetails): Order =>
  Object.fromEntries(board.lists.map((list) => [list.id, list.cards.map((card) => card.id)]));

export function BoardScreen({ boardId, userId }: { boardId: string; userId: string }) {
  const {
    board,
    error,
    unsavedNames,
    nameUnsaved,
    loadError,
    retry,
    addList,
    addCard,
    editCard,
    deleteCard,
    moveCard,
    invite,
    removeMember,
    renameBoard,
    deleteBoard,
    renameList,
    moveList,
    deleteList,
  } = useBoard(boardId);
  const today = useToday();
  /** On a phone, whether the board's actions and members are shown. */
  const [menuOpen, setMenuOpen] = useState(false);
  /** The card opened, as it was then. It stays open if the board changes under it. */
  const [opened, setOpened] = useState<Card | null>(null);
  /** The order while a card is being dragged; the board's own order otherwise. */
  const [dragged, setDragged] = useState<Order | null>(null);
  const draggedRef = useRef<Order | null>(null);

  function show(order: Order | null) {
    draggedRef.current = order;
    setDragged(order);
  }

  // Outside the board, so that a card stays open, with what was typed in it, when the board is
  // lost under it, as when its reader is removed.
  const dialog = opened && (
    <CardDialog
      key={opened.id}
      card={opened}
      members={board?.members ?? []}
      onSave={(changes) => editCard(opened.id, changes)}
      onDelete={() => deleteCard(opened.id)}
      onClose={() => setOpened(null)}
    />
  );

  // What was typed in a rename form that went away with the board or its list.
  const unsaved = unsavedNames.map(({ of, name }, i) => (
    <p key={i} role="alert">
      {of === 'list' && board
        ? `The list was not renamed, because it has been deleted. The name typed was: ${name}`
        : `The name typed was not saved: ${name}`}
    </p>
  ));

  if (!board) {
    return (
      <>
        {error ? <p role="alert">{error}</p> : loadError ? <LoadError text={loadError} onRetry={retry} /> : null}
        {unsaved}
        {dialog}
      </>
    );
  }

  /** Leaves the screen of a board that is no longer the user's, unless they have gone elsewhere meanwhile. */
  async function thenGoHome(change: Promise<void>) {
    await change;
    if (window.location.pathname === `/boards/${boardId}`) navigate('/');
  }

  const order = dragged ?? orderOf(board);
  const cards = new Map(board.lists.flatMap((list) => list.cards).map((card) => [card.id, card]));

  return (
    <>
      <div className={styles.screen} data-menu-open={menuOpen || undefined}>
        <BoardTitle
          name={board.name}
          owns={board.ownerId === userId}
          onRename={renameBoard}
          onDelete={() => thenGoHome(deleteBoard())}
          onNameDiscarded={(name) => nameUnsaved({ of: 'board', name })}
          menuOpen={menuOpen}
          onToggleMenu={() => setMenuOpen(!menuOpen)}
        />
        {error && <p role="alert">{error}</p>}
        {unsaved}
        {loadError && <LoadError text={`Could not load the board: ${loadError}`} onRetry={retry} />}
        <div className={styles.inMenu}>
          <Members
            members={board.members}
            ownerId={board.ownerId}
            userId={userId}
            onInvite={invite}
            onRemove={removeMember}
            onLeave={() => thenGoHome(removeMember(userId))}
          />
        </div>
        <DragDropProvider
          sensors={sensors}
          onDragStart={() => show(orderOf(board))}
          onDragOver={(event) => {
            if (draggedRef.current) show(move(draggedRef.current, event));
          }}
          onDragEnd={(event) => {
            const { source, canceled } = event.operation;
            const current = draggedRef.current;
            show(null);
            if (canceled || !source || !current) return;
            const cardId = String(source.id);
            const final = move(current, event);
            for (const [listId, ids] of Object.entries(final)) {
              const position = ids.indexOf(cardId);
              if (position < 0) continue;
              const card = cards.get(cardId);
              if (card && (card.listId !== listId || card.position !== position)) moveCard(cardId, listId, position);
            }
          }}
        >
          <div className={styles.lists} data-testid="lists">
            {board.lists.map((list, index) => (
              <BoardList
                key={list.id}
                list={list}
                listIndex={index}
                listCount={board.lists.length}
                onNameDiscarded={(name) => nameUnsaved({ of: 'list', name })}
                onRename={(name) => renameList(list.id, name)}
                onMove={(position) => moveList(list.id, position)}
                onDelete={() => deleteList(list.id)}
                cards={(order[list.id] ?? []).flatMap((id) => cards.get(id) ?? [])}
                members={board.members}
                today={today}
                onAddCard={(title) => addCard(list.id, title)}
                onOpenCard={setOpened}
              />
            ))}
            <div className={styles.addList}>
              <AddForm label="New list name" button="Add list" onAdd={addList} />
            </div>
          </div>
        </DragDropProvider>
      </div>
      {dialog}
    </>
  );
}

function LoadError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className={styles.loadError}>
      <p role="alert">{text}</p>
      <button onClick={onRetry}>Try again</button>
    </div>
  );
}
