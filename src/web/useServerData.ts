import { useCallback, useEffect, useRef, useState } from "react";
import { api, type ApiError } from "./api.js";

/**
 * What `path` answers, fetched on arrival, when the tab regains focus and on `reload`.
 * `change` runs a request that alters it, then reloads. Failures of either go to `onFailure`,
 * which returns the message to show, if the screen is to stay.
 */
export function useServerData<T>(path: string, onFailure: (failure: ApiError) => string | undefined) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  // Only the latest load may show its answer, and nothing may once the screen is gone.
  const latest = useRef(0);
  const shown = useRef(false);

  const fail = useCallback(
    (failure: unknown) => {
      if (shown.current) setError(onFailure(failure as ApiError) ?? "");
    },
    [onFailure],
  );

  const reload = useCallback(async () => {
    const load = ++latest.current;
    try {
      const answer = await api<T>("GET", path);
      if (load !== latest.current) return;
      setData(answer);
    } catch (failure) {
      if (load === latest.current) fail(failure);
    }
  }, [path, fail]);

  useEffect(() => {
    shown.current = true;
    void reload();
    const onFocus = () => {
      setError("");
      void reload();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      shown.current = false;
      latest.current++;
      window.removeEventListener("focus", onFocus);
    };
  }, [reload]);

  /** Resolves to whether the change was made. */
  const change = useCallback(
    async (request: () => Promise<unknown>) => {
      setError("");
      try {
        await request();
      } catch (failure) {
        fail(failure);
        return false;
      }
      await reload();
      return true;
    },
    [reload, fail],
  );

  return { data, error, reload, change, fail };
}
