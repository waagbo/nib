import pg from 'pg';
import { startApp, type AppConfig } from '../../src/server/app.ts';
import { createTestSchema } from '../database.ts';
import { startProxy } from '../proxy.ts';

type Options = Partial<Pick<AppConfig, 'trustProxy'>> & { proxy?: 'up' | 'down' };

export async function startTestApp(options: Options = {}) {
  const schema = await createTestSchema();
  const proxy = options.proxy ? await startProxy(schema.url) : undefined;
  if (options.proxy === 'down') proxy!.down();
  const app = await startApp({
    databaseUrl: proxy?.url ?? schema.url,
    port: 0,
    // Believed, so that each client counts as one address of its own for the limits.
    trustProxy: options.trustProxy ?? true,
  });
  if (options.proxy !== 'down') await app.ready;
  return {
    ...app,
    schema,
    proxy: proxy!,
    client: () => new Client(app.url),
    async stop() {
      await app.close();
      await proxy?.close();
      await schema.drop();
    },
  };
}

let clients = 0;

/** A browser-like caller: it keeps its session cookie, and has an address of its own. */
export class Client {
  cookie = '';
  /** What a trusted proxy would send; a server that trusts none ignores it. */
  address = `10.${(++clients >> 16) & 255}.${(clients >> 8) & 255}.${clients & 255}`;
  constructor(readonly baseUrl: string) {}

  async request(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
    const response = await fetch(this.baseUrl + path, {
      method,
      headers: {
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        ...(this.cookie ? { cookie: this.cookie } : {}),
        'x-forwarded-for': this.address,
        ...headers,
      },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0]!;
    const text = await response.text();
    const json = text && response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : null;
    return { status: response.status, body: json as any, headers: response.headers, text };
  }

  get = (path: string) => this.request('GET', path);
  post = (path: string, body?: unknown) => this.request('POST', path, body);
  patch = (path: string, body?: unknown) => this.request('PATCH', path, body);
  delete = (path: string) => this.request('DELETE', path);
}

let users = 0;

export async function signUp(app: { client(): Client }, name = 'Ada') {
  const client = app.client();
  const email = `${name.toLowerCase()}${++users}@example.com`;
  const response = await client.post('/api/signup', { name, email, password: 'correct horse' });
  if (response.status !== 201) throw new Error(`sign-up failed: ${response.status} ${response.text}`);
  return Object.assign(client, { user: response.body as { id: number; name: string; email: string } });
}

export type TestApp = Awaited<ReturnType<typeof startTestApp>>;
export type SignedUp = Awaited<ReturnType<typeof signUp>>;

/** A board with lists holding cards, built through the API. */
export async function makeBoard(owner: Client, lists: Record<string, string[]>) {
  const board = (await owner.post('/api/boards', { name: 'Work' })).body;
  const listIds: Record<string, number> = {};
  const cardIds: Record<string, number> = {};
  for (const [name, titles] of Object.entries(lists)) {
    listIds[name] = (await owner.post(`/api/boards/${board.id}/lists`, { name })).body.id;
    for (const title of titles) {
      cardIds[title] = (await owner.post(`/api/lists/${listIds[name]}/cards`, { title })).body.id;
    }
  }
  return { id: board.id as number, lists: listIds, cards: cardIds };
}

/** The titles on each list, after checking that positions run from 0 without gaps. */
export async function titles(client: Client, boardId: number) {
  const { body } = await client.get(`/api/boards/${boardId}`);
  return Object.fromEntries(
    body.lists.map((list: any, index: number) => {
      if (list.position !== index) throw new Error(`list positions have a gap at ${index}`);
      list.cards.forEach((card: any, at: number) => {
        if (card.position !== at) throw new Error(`card positions have a gap in ${list.name}`);
      });
      return [list.name, list.cards.map((card: any) => card.title)];
    }),
  );
}

type Answer = Awaited<ReturnType<Client['request']>>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends two requests that both have to wait for the board, and lets them go on in the
 * order they were sent.
 */
export async function inTurn(app: TestApp, boardId: number, first: () => unknown, second: () => unknown) {
  // Holds the board, so that both requests queue for it.
  const holder = new pg.Client({ connectionString: app.schema.url });
  await holder.connect();
  try {
    await holder.query('BEGIN');
    await holder.query('SELECT 1 FROM boards WHERE id = $1 FOR UPDATE', [boardId]);
    const sooner = first();
    await sleep(200);
    const later = second();
    await sleep(200);
    await holder.query('COMMIT');
    return (await Promise.all([sooner, later])) as [Answer, Answer];
  } finally {
    await holder.end();
  }
}

export async function addMember(owner: Client, boardId: number, email: string) {
  const response = await owner.post(`/api/boards/${boardId}/members`, { email });
  if (response.status !== 201) throw new Error(`invite failed: ${response.status} ${response.text}`);
}
