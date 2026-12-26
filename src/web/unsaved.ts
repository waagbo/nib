/**
 * What the browser holds that the server does not have. The browser asks before
 * the page closes while there is any.
 */
interface Holder {
  has: () => boolean;
  drop: () => void;
}

const holders: Holder[] = [];

export function holdUnsaved(holder: Holder): void {
  holders.push(holder);
}

export const hasUnsaved = () => holders.some((holder) => holder.has());

export function dropUnsaved(): void {
  holders.forEach((holder) => holder.drop());
}

window.addEventListener("beforeunload", (event) => {
  if (hasUnsaved()) event.preventDefault();
});
