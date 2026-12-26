/** Makes the browser ask before the page closes while something is not saved. */
const holders = new Set<() => boolean>();

export function holdUnsaved(hasUnsaved: () => boolean): () => void {
  holders.add(hasUnsaved);
  return () => holders.delete(hasUnsaved);
}

window.addEventListener("beforeunload", (event) => {
  if ([...holders].some((hasUnsaved) => hasUnsaved())) event.preventDefault();
});
