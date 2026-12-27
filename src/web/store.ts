import { useSyncExternalStore } from 'react';

/**
 * State that outlives the screen showing it, so that typed text and saves in progress are still
 * there when the user comes back.
 */
export class Store<S> {
  private listeners = new Set<() => void>();

  constructor(private state: S) {}

  get = () => this.state;

  set(change: Partial<S>) {
    this.state = { ...this.state, ...change };
    this.listeners.forEach((listener) => listener());
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
}

export const useStore = <S>(store: Store<S>) => useSyncExternalStore(store.subscribe, store.get);

/** Stores made on demand, one for each key. */
export function storesByKey<T>(make: (key: string) => T) {
  const stores = new Map<string, T>();
  return {
    get(key: string) {
      let store = stores.get(key);
      if (!store) stores.set(key, (store = make(key)));
      return store;
    },
    all: () => [...stores.values()],
    delete: (key: string) => void stores.delete(key),
    clear: () => stores.clear(),
  };
}
