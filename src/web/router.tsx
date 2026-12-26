import { type ReactNode, useEffect, useRef, useSyncExternalStore } from 'react';

const CHANGED = 'taskboard:navigate';

/** What each entry of the browser's history carries: its place, and whether a card was opened from the board. */
interface Entry {
  index: number;
  opened?: boolean;
}

// The page that is shown. It lags behind the address while a "back" is being asked about.
let path = location.pathname;
if (typeof history.state?.index !== 'number') history.replaceState({ index: 0 } satisfies Entry, '');
let index: number = history.state.index;
let restoring = false;
/** Asks whether the screen may be left; set by a screen that has something to lose. */
let mayLeave = () => true;

function arrive() {
  path = location.pathname;
  // An address that the user typed, such as one with a new "#", has no entry of ours.
  index = history.state?.index ?? 0;
  dispatchEvent(new Event(CHANGED));
}

addEventListener('popstate', () => {
  if (restoring) {
    restoring = false;
    return;
  }
  const to: number = history.state?.index ?? 0;
  // "Back" has already happened: a refusal goes forward again.
  if (to !== index && !mayLeave()) {
    restoring = true;
    history.go(index - to);
    return;
  }
  arrive();
});

function subscribe(listener: () => void) {
  addEventListener(CHANGED, listener);
  return () => removeEventListener(CHANGED, listener);
}

export const usePath = () => useSyncExternalStore(subscribe, () => path);

export function navigate(to: string, opened = false) {
  if (!mayLeave()) return;
  history.pushState({ index: index + 1, opened } satisfies Entry, '', to);
  arrive();
}

/** Closes what was opened on top of the page at `under`, the way "back" would. */
export function closeTo(under: string) {
  if (history.state?.opened) return history.back();
  // It was reached by its address, so there is nothing to go back to.
  if (!mayLeave()) return;
  history.replaceState({ index } satisfies Entry, '', under);
  arrive();
}

/**
 * Asks before the screen is left while `unsaved` says there is something to lose.
 * `discard` runs when the user gives it up.
 */
export function useUnsaved(unsaved: () => boolean, question: string, discard: () => void) {
  const latest = useRef({ unsaved, question, discard });
  latest.current = { unsaved, question, discard };
  useEffect(() => {
    mayLeave = () => {
      const { unsaved, question, discard } = latest.current;
      if (!unsaved()) return true;
      if (!window.confirm(question)) return false;
      discard();
      return true;
    };
    // For a reload or closing the tab, which only the browser itself can ask about.
    const unload = (event: BeforeUnloadEvent) => latest.current.unsaved() && event.preventDefault();
    addEventListener('beforeunload', unload);
    return () => {
      mayLeave = () => true;
      removeEventListener('beforeunload', unload);
    };
  }, []);
}

export function Link({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a
      href={to}
      onClick={(event) => {
        // Leave the browser its own ways of opening a link elsewhere.
        if (event.button || event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        navigate(to);
      }}
    >
      {children}
    </a>
  );
}
