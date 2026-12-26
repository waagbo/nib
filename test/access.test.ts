import { describe, expect, it } from 'vitest';
import { useServer } from './harness.js';

/* Each route of a board, with each kind of person who can call it. */

const server = useServer();

/** A board with two members, one list and one card, and a user who is not a member. */
async function setUp() {
  const owner = await server.signedUp('Ada');
  const member = await server.signedUp('Grace');
  const other = await server.signedUp('Linus');
  const stranger = await server.signedUp('Mallory');
  const board = (await owner.request('POST', '/api/boards', { name: 'Launch' })).body;
  for (const { user } of [member, other]) {
    await owner.request('POST', `/api/boards/${board.id}/members`, { email: user.email });
  }
  const list = (await owner.request('POST', `/api/boards/${board.id}/lists`, { name: 'To do' })).body;
  const card = (await owner.request('POST', `/api/lists/${list.id}/cards`, { title: 'Write' })).body;
  const read = async () => (await owner.request('GET', `/api/boards/${board.id}`)).body;
  const people = { owner, member, stranger, nobody: server.client() };
  return { people, board, list, card, other, read };
}

type Board = Awaited<ReturnType<typeof setUp>>;
type Route = [
  name: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  url: (b: Board) => string,
  body: ((b: Board) => object) | undefined,
  /** The status for the owner, a member, a person who is not a member, and no session. */
  statuses: [number, number, number, number],
];

const all = [200, 200, 404, 401] as [number, number, number, number];
const created = [201, 201, 404, 401] as [number, number, number, number];

const routes: Route[] = [
  ['read the board', 'GET', (b) => `/api/boards/${b.board.id}`, undefined, all],
  ['add a list', 'POST', (b) => `/api/boards/${b.board.id}/lists`, () => ({ name: 'Done' }), created],
  ['rename the board', 'PATCH', (b) => `/api/boards/${b.board.id}`, () => ({ name: 'Release' }), [200, 403, 404, 401]],
  ['delete the board', 'DELETE', (b) => `/api/boards/${b.board.id}`, undefined, [204, 403, 404, 401]],
  ['rename a list', 'PATCH', (b) => `/api/lists/${b.list.id}`, () => ({ name: 'Now' }), all],
  ['move a list', 'PATCH', (b) => `/api/lists/${b.list.id}`, () => ({ position: 0 }), all],
  ['delete a list', 'DELETE', (b) => `/api/lists/${b.list.id}`, undefined, [204, 204, 404, 401]],
  ['add a card', 'POST', (b) => `/api/lists/${b.list.id}/cards`, () => ({ title: 'Send' }), created],
  ['change a card', 'PATCH', (b) => `/api/cards/${b.card.id}`, () => ({ title: 'Send' }), all],
  ['move a card', 'POST', (b) => `/api/cards/${b.card.id}/move`, (b) => ({ listId: b.list.id, position: 0 }), all],
  ['delete a card', 'DELETE', (b) => `/api/cards/${b.card.id}`, undefined, [204, 204, 404, 401]],
  [
    'invite a user',
    'POST',
    (b) => `/api/boards/${b.board.id}/members`,
    (b) => ({ email: b.people.stranger.user.email }),
    // The person who is not a member invites themselves.
    [201, 403, 404, 401],
  ],
  [
    'remove a different member',
    'DELETE',
    (b) => `/api/boards/${b.board.id}/members/${b.other.user.id}`,
    undefined,
    [204, 403, 404, 401],
  ],
  [
    'remove the owner',
    'DELETE',
    (b) => `/api/boards/${b.board.id}/members/${b.people.owner.user.id}`,
    undefined,
    [403, 403, 404, 401],
  ],
  [
    'remove the member who calls in the other cases',
    'DELETE',
    (b) => `/api/boards/${b.board.id}/members/${b.people.member.user.id}`,
    undefined,
    // For the member, this is how they leave.
    [204, 204, 404, 401],
  ],
];

const roles = ['owner', 'member', 'stranger', 'nobody'] as const;

describe.each(routes)('the request to %s', (_name, method, url, body, statuses) => {
  it.each(roles.map((role, i) => [role, statuses[i]!] as const))('gives the %s %i', async (role, status) => {
    const board = await setUp();
    const before = await board.read();

    const response = await board.people[role].request(method, url(board), body?.(board));

    expect(response.status).toBe(status);
    // A refused request changes nothing.
    if (status >= 400) expect(await board.read()).toEqual(before);
  });
});

describe('the routes of a user', () => {
  it('list only the boards of the user, make a board for each user, and give 401 without a session', async () => {
    const { people, board } = await setUp();
    const boards = async (role: (typeof roles)[number]) => (await people[role].request('GET', '/api/boards')).body;

    expect(await boards('owner')).toEqual([board]);
    expect(await boards('member')).toEqual([board]);
    expect(await boards('stranger')).toEqual([]);
    expect((await people.nobody.request('GET', '/api/boards')).status).toBe(401);
    expect((await people.stranger.request('POST', '/api/boards', { name: 'Mine' })).status).toBe(201);
    expect((await people.nobody.request('POST', '/api/boards', { name: 'Mine' })).status).toBe(401);
  });
});
