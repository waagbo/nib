/** State by key that lives outside the screens, so that leaving one loses nothing. */
export function createKeyedStore<Key, Value>(empty: Value) {
  const items = new Map<Key, Value>();
  const listeners = new Set<() => void>();
  const get = (key: Key) => items.get(key) ?? empty;
  const changed = () => listeners.forEach((listener) => listener());
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    get,
    update(key: Key, change: Partial<Value>) {
      items.set(key, { ...get(key), ...change });
      changed();
    },
    delete(key: Key) {
      if (items.delete(key)) changed();
    },
    clear() {
      items.clear();
      changed();
    },
    values: () => [...items.values()],
    keys: () => [...items.keys()],
    subscribe,
    /** Resolves once `done` holds, now or after a change. */
    until(done: () => boolean): Promise<void> {
      return new Promise((resolve) => {
        const check = () => {
          if (!done()) return;
          unsubscribe();
          resolve();
        };
        const unsubscribe = subscribe(check);
        check();
      });
    },
  };
}
