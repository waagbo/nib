/** Puts `id` at `position` among `ids`, and the others make room. Past the end means last. */
export function placeAt(ids: number[], id: number, position: number): number[] {
  const others = ids.filter((other) => other !== id);
  others.splice(Math.min(position, others.length), 0, id);
  return others;
}
