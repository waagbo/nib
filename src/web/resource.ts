import { useEffect } from 'react';
import { RequestFailed, request } from './api.js';
import { useForm } from './forms.js';
import { Store, storesByKey, useStore } from './store.js';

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
   * Saves something new. Unless the server refused it, a failed save may still have happened, so
   * this reads again.
   */
  async save<R>(path: string, body: unknown, apply: (data: T, saved: R) => T) {
    try {
      const saved = await request<R>('POST', path, body);
      this.update((data) => apply(data, saved));
    } catch (error) {
      const { status } = error as RequestFailed;
      const refused = status >= 400 && status < 500;
      if (!refused) void this.load();
      throw error;
    }
  }
}

/** Resources that belong to one user, made on demand for each path. */
export const resources = storesByKey((path) => new Resource<unknown>(path));
export const resourceAt = <T>(path: string) => resources.get(path) as Resource<T>;

/** The list with this one in it: in the place of its earlier self, or else last. */
export const withAdded = <T extends { id: string }>(all: T[], added: T) =>
  all.some((each) => each.id === added.id) ? all.map((each) => (each.id === added.id ? added : each)) : [...all, added];

/** A form that adds something to what the resource holds. */
export function useAddForm<T, R>(key: string, resource: Resource<T>, path: string, add: (data: T, added: R) => T) {
  return useForm(key, (values, id) => resource.save<R>(path, { ...values, id }, add));
}

export function useResource<T>(resource: Resource<T>) {
  useEffect(() => void resource.load(), [resource]);
  return useStore(resource);
}
