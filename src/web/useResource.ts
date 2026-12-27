import { useCallback, useEffect, useRef, useState } from "react";
import { api, type ApiError } from "./api.js";

/**
 * What a GET gives, loaded now and again when the user returns to the tab.
 * A failed reload keeps what is already shown.
 */
export function useResource<Data>(path: string) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState<ApiError>();
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    // That something is gone stays said until an answer says otherwise.
    setError((current) => (current?.status === 404 ? current : undefined));
    try {
      const result = await api<Data>("GET", path);
      if (request !== latest.current) return;
      setData(result);
      setError(undefined);
    } catch (failure) {
      if (request === latest.current) setError(failure as ApiError);
    }
  }, [path]);

  /** Applies a saved change at once. An answer still under way is out of date. */
  const change = useCallback((apply: (data: Data) => Data) => {
    latest.current++;
    setData((current) => (current === undefined ? current : apply(current)));
  }, []);

  useEffect(() => {
    void reload();
    const onReturn = () => {
      if (document.visibilityState === "visible") void reload();
    };
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    return () => {
      latest.current++;
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
    };
  }, [reload]);

  return { data, error, reload, change };
}
