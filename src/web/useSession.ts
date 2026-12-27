import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "../shared/types.js";
import { api, noteSessionChange, onSessionEnd, type ApiError } from "./api.js";
import { navigate } from "./router.js";
import { haltChanges } from "./screens/changeQueue.js";
import { dropUnsaved, hasUnsaved } from "./unsaved.js";

/** Tells the other tabs, which share the cookie, who is logged in now. */
const tabs = new BroadcastChannel("taskboard-session");
interface News {
  userId: number | null;
}
const tellTabs = (userId: number | null) => tabs.postMessage({ userId } satisfies News);

const sessionEnded = "Your session has ended. Log in again.";

/** Who is logged in, and how that changes. */
export function useSession() {
  // `null` means: not logged in.
  const [user, setUser] = useState<User | null>();
  /** What the login screen has to say first. */
  const [notice, setNotice] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");
  /** The user that the screen shows, readable at once. `undefined` while loading. */
  const shown = useRef<number | null>(undefined);
  /** Whose typed text and waiting moves the browser holds. */
  const owner = useRef<number>(undefined);
  const loads = useRef(0);

  const show = useCallback((next: User | null) => {
    shown.current = next && next.id;
    setUser(next);
  }, []);

  const signOut = useCallback(
    (why: string) => {
      setNotice(why);
      setLogoutError("");
      show(null);
    },
    [show],
  );

  const enter = useCallback(
    (next: User) => {
      // What one user typed is not for another to see.
      const another = owner.current !== undefined && owner.current !== next.id;
      if (another) dropUnsaved();
      if (another || location.pathname === "/signup") navigate("/");
      owner.current = next.id;
      setNotice("");
      show(next);
    },
    [show],
  );

  useEffect(() => onSessionEnd(() => signOut(owner.current === undefined ? "" : sessionEnded)), [signOut]);

  const load = useCallback(async () => {
    const mine = ++loads.current;
    setLoadError("");
    try {
      const found = await api<User>("GET", "/api/me");
      if (mine === loads.current) enter(found);
    } catch (failure) {
      // After a 401 the listener above has spoken.
      if (mine === loads.current && (failure as ApiError).status !== 401) setLoadError((failure as Error).message);
    }
  }, [enter]);
  useEffect(() => void load(), [load]);

  useEffect(() => {
    const hear = ({ data: { userId } }: MessageEvent<News>) => {
      if (userId === shown.current) return;
      // What is under way belongs to the session that was.
      noteSessionChange();
      loads.current++;
      if (shown.current !== null) {
        if (shown.current !== undefined) haltChanges();
        signOut(shown.current === undefined ? "" : sessionEnded);
      }
      // Follow a login, but not of another user while this tab holds someone's
      // text: that goes only when the other user logs in here.
      if (userId !== null && (owner.current === undefined || owner.current === userId)) void load();
    };
    tabs.addEventListener("message", hear);
    return () => tabs.removeEventListener("message", hear);
  }, [load, signOut]);

  /** After a login or sign-up in this tab. */
  const signedIn = useCallback(
    (next: User) => {
      noteSessionChange();
      enter(next);
      tellTabs(next.id);
    },
    [enter],
  );

  function loggedOut(why: string) {
    noteSessionChange();
    dropUnsaved();
    owner.current = undefined;
    navigate("/");
    signOut(why);
    tellTabs(null);
  }

  /** After a logout that nothing confirmed: asks the server whether it happened. */
  async function checkLogout() {
    try {
      await api<User>("GET", "/api/me");
      setLogoutError("Could not confirm the logout. You are still logged in.");
    } catch (failure) {
      const { status, message } = failure as ApiError;
      if (status === 401) loggedOut("You are logged out.");
      else setLogoutError(`Could not confirm the logout. ${message}`);
    }
  }

  async function logOut() {
    const question = "Log out? Text you typed and changes that are not yet saved will be lost.";
    if (hasUnsaved() && !confirm(question)) return;
    setLoggingOut(true);
    setLogoutError("");
    try {
      await api("POST", "/api/logout");
      loggedOut("");
    } catch (failure) {
      const { message, maybeSaved } = failure as ApiError;
      if (maybeSaved) await checkLogout();
      else setLogoutError(`Not logged out: ${message}`);
    }
    setLoggingOut(false);
  }

  return { user, notice, loadError, load, signedIn, logOut, loggingOut, logoutError };
}
