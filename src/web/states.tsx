export const Loading = () => <p role="status">Loading…</p>;

export function Failed({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div role="alert">
      <p>{message}</p>
      <button type="button" onClick={retry}>
        Try again
      </button>
    </div>
  );
}

export const FormError = ({ message }: { message: string }) => (message ? <p role="alert">{message}</p> : null);
