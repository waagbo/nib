/** Makes the browser ask before the page closes while something is not saved. */
const holders: (() => boolean)[] = [];

export function holdUnsaved(hasUnsaved: () => boolean): void {
  holders.push(hasUnsaved);
}

window.addEventListener("beforeunload", (event) => {
  if (holders.some((hasUnsaved) => hasUnsaved())) event.preventDefault();
});
