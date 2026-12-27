import type { Removals } from '../boardStore.js';
import { useStore, type Store } from '../store.js';

/**
 * Removals that got no answer, of what turns out to be gone: there is no place left beside it to
 * say so.
 */
export function UnconfirmedRemovals({ store, there }: { store: Store<Removals>; there: { id: string }[] }) {
  const { errors, unconfirmed } = useStore(store);
  const gone = unconfirmed.filter((id) => errors[id] && !there.some((each) => each.id === id));
  return gone.map((id) => (
    <div key={id} role="alert">
      <p>{errors[id]}</p>
      <button
        type="button"
        onClick={() => {
          const { [id]: _read, ...others } = store.get().errors;
          store.set({ errors: others });
        }}
      >
        Dismiss
      </button>
    </div>
  ));
}
