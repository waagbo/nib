export const Loading = () => <p role="status">Loading…</p>;

export function Failed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="error">
      <p>{message}</p>
      <button onClick={onRetry}>Try again</button>
    </div>
  );
}
