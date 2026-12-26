/** The one way the browser talks to the server, so that every screen meets errors the same way. */

export interface User {
  id: number;
  name: string;
  email: string;
}

export class ApiError extends Error {
  constructor(
    /** 0 when the server could not be reached. */
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

let loggedOutListener = () => {};

/** Called when a request finds that the login has ended. */
export function onLoggedOut(listener: () => void) {
  loggedOutListener = listener;
}

async function request<T>(method: string, path: string, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body && { "content-type": "application/json" },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  }
  const data = response.status === 204 ? undefined : await response.json().catch(() => undefined);
  if (response.ok) return data as T;
  // At log in, 401 means a wrong password, not an ended login.
  if (response.status === 401 && path !== "/login") loggedOutListener();
  throw new ApiError(response.status, data?.error ?? "Something went wrong. Try again.");
}

export const api = {
  signUp: (input: { name: string; email: string; password: string }) => request<User>("POST", "/signup", input),
  logIn: (input: { email: string; password: string }) => request<User>("POST", "/login", input),
  logOut: () => request<void>("POST", "/logout"),
  me: () => request<User>("GET", "/me"),
};

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
