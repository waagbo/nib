export class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}
export const invalid = (message: string) => new HttpError(400, message);
export const notFound = () => new HttpError(404, "Not found");
export const ownerOnly = (message = "Only the board's owner can do that") => new HttpError(403, message);

const NETWORK_CODES = new Set([
  "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EPIPE", "ENOTFOUND", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN",
]);
// SQLSTATE classes: connection (08), authorisation (28), resources (53), operator intervention (57).
const SQL_CLASSES = ["08", "28", "53", "57"];
const SQL_CODES = new Set(["3D000", "55P03"]);
const DRIVER_MESSAGES = /connection terminated|timeout exceeded when trying to connect|query read timeout|not queryable|timeout expired/i;

/** Whether the database could not be reached or did not answer in time. */
export function isDatabaseUnavailable(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error instanceof AggregateError) return error.errors.some(isDatabaseUnavailable);
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string") {
    if (NETWORK_CODES.has(code) || SQL_CODES.has(code)) return true;
    if (code.length === 5 && SQL_CLASSES.includes(code.slice(0, 2))) return true;
  }
  return DRIVER_MESSAGES.test(error.message);
}
