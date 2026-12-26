import { useEffect, useRef } from 'react';

// What has been typed and not saved, wherever on the screen it is.
const entries = new Set<{ scope: string; text: string }>();

/** Marks text as unsaved for as long as it is not null. */
export function useUnsaved(text: string | null, scope = '') {
  const entry = useRef({ scope, text: '' });
  entry.current.text = text ?? '';
  const unsaved = text !== null;
  useEffect(() => {
    const current = entry.current;
    if (unsaved) entries.add(current);
    return () => void entries.delete(current);
  }, [unsaved]);
}

export const unsavedTexts = (scope?: string) =>
  [...entries].filter((entry) => scope === undefined || entry.scope === scope).map((entry) => entry.text).filter((text) => text.trim());

/** Asks before anything unsaved is thrown away. */
export const confirmLeave = () => entries.size === 0 || window.confirm('Leave without saving what you typed?');

window.addEventListener('beforeunload', (event) => entries.size > 0 && event.preventDefault());
