import { useEffect, useState } from 'react';

const CHANGED = 'pathchange';
let unsaved = false;

/** While true, the app asks before anything would throw the text away. */
export function setUnsaved(value: boolean) {
  unsaved = value;
}

export const confirmDiscard = () => !unsaved || window.confirm('Throw away your unsaved changes?');

export function navigate(path: string) {
  window.history.pushState(null, '', path);
  window.dispatchEvent(new Event(CHANGED));
}

window.addEventListener('beforeunload', (event) => {
  if (unsaved) event.preventDefault();
});

export function usePath() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    let current = window.location.pathname;
    const changed = () => {
      current = window.location.pathname;
      setPath(current);
    };
    const back = () => {
      if (confirmDiscard()) {
        unsaved = false;
        changed();
      } else {
        window.history.pushState(null, '', current);
      }
    };
    window.addEventListener(CHANGED, changed);
    window.addEventListener('popstate', back);
    return () => {
      window.removeEventListener(CHANGED, changed);
      window.removeEventListener('popstate', back);
    };
  }, []);
  return path;
}
