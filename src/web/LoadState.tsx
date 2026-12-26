/** In place of a screen's content while it is being fetched, or when that failed. */
export function LoadState({ error, onRetry }: { error: string; onRetry: () => void }) {
  if (!error) return <p>Loading…</p>;
  return (
    <>
      <p className="error" role="alert">
        {error}
      </p>
      <button onClick={onRetry}>Try again</button>
    </>
  );
}
