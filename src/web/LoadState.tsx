export function LoadState({ error, retry }: { error?: string; retry: () => void }) {
  if (!error) return <p className="loading">Loading…</p>;
  return (
    <div className="loading">
      <p role="alert">{error}</p>
      <button onClick={retry}>Try again</button>
    </div>
  );
}
