import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { ApiError, request } from './api.js';

export interface Loaded<T> {
  /** What the server last sent. It stays while a reload runs or after one fails. */
  data: T | undefined;
  error: ApiError | undefined;
  reload: () => Promise<void>;
  setData: Dispatch<SetStateAction<T | undefined>>;
}

export function useLoad<T>(path: string): Loaded<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<ApiError>();
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++latest.current;
    setError(undefined);
    try {
      const answer = await request<T>('GET', path);
      // An older answer must not replace a newer one.
      if (mine === latest.current) setData(answer);
    } catch (caught) {
      if (mine === latest.current) setError(caught as ApiError);
    }
  }, [path]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { data, error, reload, setData };
}
