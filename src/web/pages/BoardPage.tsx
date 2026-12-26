import { useCallback, useState } from 'react';
import { LIMITS, type Card, type User } from '../../shared/types';
import { api } from '../api';
import { AddForm } from '../components/AddForm';
import { CardDialog } from '../components/CardDialog';
import { EditableName } from '../components/EditableName';
import { Lists } from '../components/Lists';
import { Members } from '../components/Members';
import { navigate } from '../router';
import styles from './BoardPage.module.css';
import { useBoard } from './useBoard';

export function BoardPage({ boardId, user, expired }: { boardId: number; user: User; expired: boolean }) {
  const { board, setBoard, change, leave, failed, reload } = useBoard(boardId, expired);
  const [openCard, setOpenCard] = useState<Card>();

  const closeCard = useCallback(() => setOpenCard(undefined), []);

  if (!board) {
    return (
      <main className={styles.loading}>
        {failed ? (
          <button type="button" onClick={() => void reload()}>
            Try again
          </button>
        ) : (
          'Loading…'
        )}
      </main>
    );
  }
  const owner = board.ownerId === user.id;

  const remove = async () => {
    if (!confirm(`Delete the board "${board.name}" with all its lists and cards? This cannot be undone.`)) return;
    await change(() => api('DELETE', `/boards/${board.id}`).then(() => navigate('/')));
  };

  return (
    <main className={styles.page}>
      <div className={styles.bar}>
        <h1>
          {owner ? (
            <EditableName
              label="Board name"
              name={board.name}
              onSave={(name) => void change(() => api('PATCH', `/boards/${board.id}`, { name }))}
            />
          ) : (
            board.name
          )}
        </h1>
        <Members board={board} user={user} change={change} leave={leave} />
        {owner && (
          <button type="button" className="danger" onClick={remove}>
            Delete board
          </button>
        )}
      </div>

      <Lists
        board={board}
        setBoard={setBoard}
        change={change}
        onOpen={setOpenCard}
        addList={
          <AddForm
            label="Name of a new list"
            button="Add list"
            maxLength={LIMITS.name}
            onAdd={async (name) => (await change(() => api('POST', `/boards/${board.id}/lists`, { name }))) === 'done'}
          />
        }
      />

      {openCard && (
        <CardDialog
          key={openCard.id}
          card={openCard}
          members={board.members}
          change={change}
          onClose={closeCard}
        />
      )}
    </main>
  );
}
