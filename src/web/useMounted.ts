import { useEffect, useRef } from 'react';

/**
 * Whether the component is still on the screen. A request can end after it has gone, and then
 * must not close what has been opened in its place.
 */
export function useMounted() {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => void (mounted.current = false);
  }, []);
  return mounted;
}
