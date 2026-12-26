export class ApiError extends Error {
  constructor(
    /** 0 when no answer came. */
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<Result>(method: "GET" | "POST", path: string, body?: unknown): Promise<Result> {
  let response: Response;
  let data: unknown;
  try {
    response = await fetch(path, {
      method,
      headers: body === undefined ? {} : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    data = await response.json();
  } catch {
    throw new ApiError(0, "Cannot reach the server.");
  }
  if (!response.ok) {
    const message = (data as { error?: string }).error;
    throw new ApiError(response.status, message ?? "Something went wrong.");
  }
  return data as Result;
}
