/** Returns a copy of `ids` with `id` at `position`; past the end means last. */
export function placeAt(ids: readonly number[], id: number, position: number): number[] {
  const others = ids.filter((other) => other !== id);
  others.splice(Math.min(position, others.length), 0, id);
  return others;
}
