import { type ReactNode, useEffect, useRef, useSyncExternalStore } from 'react';

const CHANGED = 'taskboard:navigate';

/** What each entry of the browser's history carries. */
interface Entry {
  index: number;
  /** How many entries back the page is that this one was opened on top of; 0 when on none. */
  beneath: number;
}

// The page that is shown. It lags behind the address while a "back" is being refused.
let path = location.pathname;
if (typeof history.state?.index !== 'number') history.replaceState({ index: 0, beneath: 0 } satisfies Entry, '');
let { index, beneath }: Entry = history.state;
/** Set from asking to go back until the browser has done it, so that it is not asked twice. */
let closing = false;
/** Says whether the screen may be left, asking if need be; set by a screen that has something to lose. */
let mayLeave = () => true;

function arrive() {
  path = location.pathname;
  ({ index, beneath } = history.state as Entry);
  dispatchEvent(new Event(CHANGED));
}

addEventListener('popstate', () => {
  closing = false;
  const entry: Entry | null = history.state;
  if (!entry) {
    // A new "#" in the address: an entry of the browser's own, on the same page.
    history.replaceState({ index: index + 1, beneath: beneath && beneath + 1 } satisfies Entry, '');
    return arrive();
  }
  // "Back" has already happened: a refusal goes forward again. Between entries of one
  // page, as on arriving back after such a refusal, nothing is left.
  if (location.pathname !== path && !mayLeave()) return history.go(index - entry.index);
  arrive();
});

function subscribe(listener: () => void) {
  addEventListener(CHANGED, listener);
  return () => removeEventListener(CHANGED, listener);
}

export const usePath = () => useSyncExternalStore(subscribe, () => path);

export function navigate(to: string, { opened = false } = {}) {
  if (!mayLeave()) return;
  history.pushState({ index: index + 1, beneath: opened ? 1 : 0 } satisfies Entry, '', to);
  arrive();
}

/** Closes what was opened on top of the page at `under`, the way "back" would. */
export function closeTo(under: string) {
  if (closing) return;
  if (beneath) {
    closing = true;
    return history.go(-beneath);
  }
  // It was reached by its address, so there is nothing to go back to.
  if (!mayLeave()) return;
  history.replaceState({ index, beneath: 0 } satisfies Entry, '', under);
  arrive();
}

interface Unsaved {
  /** Something is being sent, whose outcome the user has yet to hear: the screen stays. */
  sending: () => boolean;
  /** There is something to lose. */
  unsaved: () => boolean;
  question: string;
  /** Runs when the user gives it up. */
  discard: () => void;
}

/** Keeps the screen from being left without a word while it has something to lose. */
export function useUnsaved(screen: Unsaved) {
  const latest = useRef(screen);
  latest.current = screen;
  useEffect(() => {
    mayLeave = () => {
      const { sending, unsaved, question, discard } = latest.current;
      if (sending()) return false;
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
