/*
 * A card move shows on the screen before the server has it. A request that
 * overtakes it can lose it: a list deletion would delete a card that the member
 * moved out. Such requests run here, one after the other.
 *
 * The queue is outside the components, so that a visit to a different page keeps
 * the order.
 */
let last: Promise<unknown> = Promise.resolve();

/** Runs the request after all requests that came here before it. */
export function inOrder<T>(request: () => Promise<T>) {
  const result = last.then(request);
  // A failure is for the caller. The next request runs also then.
  last = result.catch(() => {});
  return result;
}
