/** A browser-like HTTP client: it keeps the session cookie. */
export function client(baseUrl: string) {
  let cookie = '';
  async function request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(baseUrl + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(cookie ? { cookie } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0]!;
    const text = await response.text();
    let json: any;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: response.status, body: json, text, headers: response.headers };
  }
  return {
    request,
    get: (path: string) => request('GET', path),
    post: (path: string, body?: unknown) => request('POST', path, body),
  };
}

export type Client = ReturnType<typeof client>;

let users = 0;
export async function signedUp(baseUrl: string, name = 'Ada', email = `User${++users}-${Date.now()}@Example.com`) {
  const http = client(baseUrl);
  const password = 'correct horse';
  const res = await http.post('/api/signup', { name, email, password });
  if (res.status !== 201) throw new Error(`sign-up failed: ${res.status} ${res.text}`);
  return { ...http, user: res.body as { id: string; name: string; email: string }, password };
}
