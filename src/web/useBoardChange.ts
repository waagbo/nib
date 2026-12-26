import { useState } from "react";
import type { ApiError } from "./api.js";

/**
 * Changes to something on the open Board. A 404 here may be about that thing or the whole Board,
 * so the message is kept by the caller and the reload tells which.
 */
export function useBoardChange(reload: () => Promise<void>, fail: (failure: unknown) => void) {
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);

  /** Resolves to whether the change was made. */
  async function change(request: () => Promise<unknown>) {
    setBusy(true);
    setProblem("");
    let made = false;
    try {
      await request();
      made = true;
    } catch (failure) {
      const { status, message } = failure as ApiError;
      if (status === 401) fail(failure);
      else setProblem(message);
    }
    // Even after a failure, to show how things really are.
    await reload();
    setBusy(false);
    return made;
  }

  return { change, problem, busy };
}
