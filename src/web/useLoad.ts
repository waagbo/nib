import { useCallback, useEffect, useRef, useState } from 'react';
import type { ApiError } from './api.ts';

interface State<T> {
  data?: T;
  error?: ApiError;
}

/**
 * Data from the server. An answer is dropped when a newer request was made, or when
 * `hold` says the screen has something of its own that the answer would overwrite.
 */
export function useLoad<T>(load: () => Promise<T>, hold: () => boolean = () => false) {
  const [state, setState] = useState<State<T>>({});
  const latest = useRef(0);
  const saved = useRef<T>(undefined);
  const loadRef = useRef(load);
  const holdRef = useRef(hold);
  loadRef.current = load;
  holdRef.current = hold;

  const reload = useCallback(async () => {
    const request = ++latest.current;
    const wanted = () => request === latest.current && !holdRef.current();
    setState((old) => ({ data: old.data }));
    try {
      const data = await loadRef.current();
      if (!wanted()) return;
      saved.current = data;
      setState({ data });
    } catch (error) {
      if (wanted()) setState((old) => ({ data: old.data, error: error as ApiError }));
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return {
    ...state,
    reload,
    /** Shows a change before the server has confirmed it. */
    show: (change: (data: T) => T) => {
      latest.current++;
      setState((old) => (old.data === undefined ? old : { data: change(old.data) }));
    },
    /** Goes back to what the server last sent. */
    revert: () => setState({ data: saved.current }),
  };
}
