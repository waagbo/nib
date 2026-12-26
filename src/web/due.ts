const two = (number: number) => String(number).padStart(2, '0');

/** Whether the day is over, where the viewer is. */
export function isPassed(dueDate: string | null, now: Date): boolean {
  return dueDate !== null && dueDate < `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
