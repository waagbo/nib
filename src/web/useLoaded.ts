import { useCallback, useEffect, useState } from "react";
import { messageOf } from "./api.js";

/** What a screen shows, fetched when it opens. `load` must keep the same identity between renders. */
export function useLoaded<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setError("");
    try {
      setData(await load());
    } catch (error) {
      // What is on the screen may no longer be true, so it goes.
      setData(undefined);
      setError(messageOf(error));
    }
  }, [load]);

  useEffect(() => void reload(), [reload]);

  return { data, setData, error, reload };
}
