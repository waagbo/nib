import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "../shared/types.js";
import { api, newSession, onSessionEnd, type ApiError } from "./api.js";
import { navigate } from "./router.js";
import { dropUnsaved, hasUnsaved } from "./unsaved.js";

/** Who is logged in, and how that changes. */
export function useSession() {
  // `null` means: not logged in.
  const [user, setUser] = useState<User | null>();
  const [ended, setEnded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  /** Whose typed text and waiting moves the browser holds. */
  const owner = useRef<number>(undefined);

  useEffect(
    () =>
      onSessionEnd(() => {
        setEnded(owner.current !== undefined);
        setLogoutError("");
        setUser(null);
      }),
    [],
  );

  const load = useCallback(async () => {
    setLoadError("");
    try {
      const found = await api<User>("GET", "/api/me");
      owner.current = found.id;
      setUser(found);
    } catch (failure) {
      // After a 401 the listener above has spoken.
      if ((failure as ApiError).status !== 401) setLoadError((failure as Error).message);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const signedIn = useCallback((next: User) => {
    newSession();
    // What one user typed is not for another to see.
    const another = owner.current !== undefined && owner.current !== next.id;
    if (another) dropUnsaved();
    if (another || location.pathname === "/signup") navigate("/");
    owner.current = next.id;
    setEnded(false);
    setUser(next);
  }, []);

  async function logOut() {
    const question = "Log out? Text you typed and moves that are not yet saved will be lost.";
    if (hasUnsaved() && !confirm(question)) return;
    setLoggingOut(true);
    setLogoutError("");
    try {
      await api("POST", "/api/logout");
      newSession();
      dropUnsaved();
      owner.current = undefined;
      navigate("/");
      setEnded(false);
      setUser(null);
    } catch (failure) {
      const { message, maybeSaved } = failure as ApiError;
      setLogoutError(maybeSaved ? `Could not confirm the logout. ${message}` : `Not logged out: ${message}`);
    }
    setLoggingOut(false);
  }

  return { user, ended, loadError, load, signedIn, logOut, loggingOut, logoutError };
}
