import { useEffect } from 'react';
import { RequestFailed, request, type Method } from './api.js';
import { useForm } from './forms.js';
import { Store, storesByKey, useStore } from './store.js';

interface Loaded<T> {
  data?: T;
  loading: boolean;
  failure?: RequestFailed;
  /** The server said it is not there for this user, and has not given it since. */
  gone?: boolean;
}

/** Something read from the server, kept up to date with what the user saves. */
export class Resource<T> extends Store<Loaded<T>> {
  private latestLoad = 0;
  private revision = 0;
  private saving = new Set<Promise<void>>();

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
      this.set({ data, loading: false, gone: false });
    } catch (error) {
      if (load !== this.latestLoad) return;
      const failure = error as RequestFailed;
      // What was here is no longer the user's to see.
      this.set({ loading: false, failure, ...(failure.status === 404 && { data: undefined, gone: true }) });
    }
  };

  /** For what the user has just deleted: it is gone, whatever an answer still on its way says. */
  drop(failure: RequestFailed) {
    this.latestLoad++;
    this.revision++;
    this.set({ data: undefined, loading: false, failure, gone: true });
  }

  /** Applies a change that the server has confirmed. */
  update(change: (data: T) => T) {
    this.revision++;
    const { data } = this.get();
    if (data !== undefined) this.set({ data: change(data) });
  }

  /**
   * Sends a change: an addition, an edit or a removal. Every change goes through here, so that
   * `pending` knows of it. A failed one may still have happened, and a refusal may mean that what is
   * shown is out of date (403, 404, 409), so then this reads again.
   */
  change<R>(method: Method, path: string, body: unknown, apply: (data: T, answer: R) => T) {
    const sending = (async () => {
      try {
        const answer = await request<R>(method, path, body);
        this.update((data) => apply(data, answer));
      } catch (error) {
        const { status } = error as RequestFailed;
        const refused = status >= 400 && status < 500;
        if (!refused || [403, 404, 409].includes(status)) void this.load();
        throw error;
      }
    })();
    this.saving.add(sending);
    const done = () => void this.saving.delete(sending);
    sending.then(done, done);
    return sending;
  }

  /** Resolves when the changes under way now have been answered, however they ended. */
  async pending() {
    await Promise.allSettled(this.saving);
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
  return useForm(
    key,
    (values, id) => resource.change<R>('POST', path, { ...values, id }, add),
    () => !!resource.get().gone,
  );
}

export function useResource<T>(resource: Resource<T>) {
  useEffect(() => void resource.load(), [resource]);
  return useStore(resource);
}
