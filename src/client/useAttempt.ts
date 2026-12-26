import { useState } from "react";

/** Runs one action at a time for a part of a screen, keeping why the last one failed. */
export function useAttempt() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function attempt(action: () => Promise<void>) {
    setError("");
    setBusy(true);
    try {
      await action();
    } catch (failure) {
      setError((failure as Error).message);
    }
    setBusy(false);
  }

  return { error, setError, busy, attempt };
}
