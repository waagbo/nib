import { useEffect, useRef } from "react";

/** Whether the screen is still showing, for a request that answers after the User has moved on. */
export function useOnScreen() {
  const onScreen = useRef(true);
  useEffect(() => {
    onScreen.current = true;
    return () => {
      onScreen.current = false;
    };
  }, []);
  return onScreen;
}
