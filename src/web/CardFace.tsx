import type { Card } from './api.ts';

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

/** The date of today on this device, as `YYYY-MM-DD`. */
function today() {
  const now = new Date();
  const two = (part: number) => String(part).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** What the Board shows of a Card. */
export function CardFace({ card }: { card: Card }) {
  const passed = card.dueDate !== null && card.dueDate < today();
  return (
    <>
      {card.title}
      {card.dueDate && ' '}
      {card.dueDate && (
        <span className={passed ? 'due passed' : 'due'}>
          {passed ? 'Overdue:' : 'Due'} {dateFormat.format(new Date(card.dueDate))}
        </span>
      )}
    </>
  );
}
