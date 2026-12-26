import { useEffect } from 'react';
import { RequestFailed, request } from './api.js';
import { Store, useStore } from './store.js';

interface Loaded<T> {
  data?: T;
  loading: boolean;
  failure?: RequestFailed;
}

/** Something read from the server, kept up to date with what the user saves. */
export class Resource<T> extends Store<Loaded<T>> {
  private latestLoad = 0;
  private revision = 0;

  constructor(private path: string) {
    super({ loading: true });
  }

  load = async (): Promise<void> => {
    const load = ++this.latestLoad;
    const revision = this.revision;
    this.set({ loading: true, failure: undefined });
    try {
      const data = await request<T>('GET', this.path);
      if (load !== this.latestLoad) return;
      // Something was saved while this was on its way, so it may be out of date.
      if (revision !== this.revision) return this.load();
      this.set({ data, loading: false });
    } catch (error) {
      if (load !== this.latestLoad) return;
      this.set({ loading: false, failure: error as RequestFailed });
    }
  };

  /** Applies a change that the server has confirmed. */
  update(change: (data: T) => T) {
    this.revision++;
    const { data } = this.get();
    if (data !== undefined) this.set({ data: change(data) });
  }

  /**
   * Saves something new. When no answer came, it may still have been saved, so this reads again.
   */
  async save<R>(path: string, body: unknown, apply: (data: T, saved: R) => T) {
    try {
      const saved = await request<R>('POST', path, body);
      this.update((data) => apply(data, saved));
    } catch (error) {
      if ((error as RequestFailed).status === 0) void this.load();
      throw error;
    }
  }
}

export function useResource<T>(resource: Resource<T>) {
  useEffect(() => void resource.load(), [resource]);
  return useStore(resource);
}
