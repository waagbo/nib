export const Loading = () => <p role="status">Loading…</p>;

export function Failed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="error">
      <p>{message}</p>
      <button onClick={onRetry}>Try again</button>
    </div>
  );
}

/** A message that stays until the user has read it. */
export function Notice({ messages, onDismiss }: { messages: string[]; onDismiss: () => void }) {
  return (
    <div role="alert" className="error">
      {messages.map((message, index) => (
        <p key={index}>{message}</p>
      ))}
      <button onClick={onDismiss}>Dismiss</button>
    </div>
  );
}
