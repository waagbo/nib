import { describe, expect, it } from 'vitest';
import type { FullBoard } from '../src/shared/api.js';
import { useServer } from './harness.js';

const server = useServer();

/** A board of Ada with a member Grace, and the lists "To do" (cards A, B), "Doing" (card X) and "Done". */
async function newBoard() {
  const ada = await server.signedUp('Ada');
  const grace = await server.signedUp('Grace');
  const board = (await ada.request('POST', '/api/boards', { name: 'Launch' })).body;
  await ada.request('POST', `/api/boards/${board.id}/members`, { email: grace.user.email });
  const ids: Record<string, number> = {};
  for (const [name, titles] of [['To do', ['A', 'B']], ['Doing', ['X']], ['Done', []]] as const) {
    ids[name] = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name })).body.id;
    for (const title of titles) {
      ids[title] = (await ada.request('POST', `/api/lists/${ids[name]}/cards`, { title })).body.id;
    }
  }
  const path = `/api/boards/${board.id}`;
  const read = () => ada.request('GET', path);
  /** Each list as "name:titles", after a new load. Also checks the positions. */
  const lists = async () => {
    const { lists } = (await read()).body as FullBoard;
    expect(lists.map((list) => list.position)).toEqual(lists.map((_, i) => i));
    return lists.map((list) => {
      expect(list.cards.map((card) => card.position)).toEqual(list.cards.map((_, i) => i));
      return `${list.name}:${list.cards.map((card) => card.title).join('')}`;
    });
  };
  /** The number of rows that the database still has for this board. */
  const rows = async () => {
    const { rows } = await server.db.query(
      `SELECT (SELECT count(*) FROM board_members WHERE board_id = $1)::int AS members,
              (SELECT count(*) FROM lists WHERE board_id = $1)::int AS lists,
              (SELECT count(*) FROM cards WHERE id = ANY ($2))::int AS cards`,
      [board.id, [ids.A, ids.B, ids.X]],
    );
    return rows[0];
  };
  return { ada, grace, board, ids, path, read, lists, rows };
}

const initial = ['To do:AB', 'Doing:X', 'Done:'];

describe('a board rename', () => {
  it('changes the name, without spaces at the ends', async () => {
    const { ada, board, path, read } = await newBoard();

    const response = await ada.request('PATCH', path, { name: '  Release  ' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ ...board, name: 'Release' });
    expect((await read()).body.name).toBe('Release');
  });

  it.each([
    ['an empty name', { name: '' }],
    ['a name of spaces', { name: '   ' }],
    ['a name that is not text', { name: 5 }],
    ['no name', {}],
  ])('refuses %s', async (_label, body) => {
    const { ada, path, read } = await newBoard();

    expect((await ada.request('PATCH', path, body)).status).toBe(400);
    expect((await read()).body.name).toBe('Launch');
  });
});

describe('a board deletion', () => {
  it('deletes the board with its lists, cards and memberships', async () => {
    const { ada, grace, path, rows } = await newBoard();

    const response = await ada.request('DELETE', path);

    expect(response.status).toBe(204);
    expect(await rows()).toEqual({ members: 0, lists: 0, cards: 0 });
    for (const person of [ada, grace]) {
      expect((await person.request('GET', path)).status).toBe(404);
      expect((await person.request('GET', '/api/boards')).body).toEqual([]);
    }
  });
});

describe('a list rename', () => {
  it('changes the name, and keeps the place and the cards', async () => {
    const { ada, grace, ids, lists } = await newBoard();

    const response = await grace.request('PATCH', `/api/lists/${ids.Doing}`, { name: ' Now ' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: ids.Doing, name: 'Now', position: 1 });
    expect((await ada.request('PATCH', `/api/lists/${ids.Done}`, {})).body.name).toBe('Done');
    expect(await lists()).toEqual(['To do:AB', 'Now:X', 'Done:']);
  });

  it.each([
    ['an empty name', { name: '' }],
    ['a name of spaces', { name: '   ' }],
    ['a name that is not text', { name: 5 }],
    ['a name that is null', { name: null }],
    ['an empty name with a position', { name: '', position: 0 }],
  ])('refuses %s', async (_label, body) => {
    const { ada, ids, lists } = await newBoard();

    expect((await ada.request('PATCH', `/api/lists/${ids.Doing}`, body)).status).toBe(400);
    expect(await lists()).toEqual(initial);
  });
});

describe('a new order of lists', () => {
  it.each([
    ['to the first place', 'Done', 0, ['Done:', 'To do:AB', 'Doing:X']],
    ['to the last place', 'To do', 2, ['Doing:X', 'Done:', 'To do:AB']],
    ['to the right', 'To do', 1, ['Doing:X', 'To do:AB', 'Done:']],
    ['to the same place', 'Doing', 1, initial],
    ['past the last place, so it goes last', 'To do', 3, ['Doing:X', 'Done:', 'To do:AB']],
    ['far past the last place, so it goes last', 'Doing', 1e300, ['To do:AB', 'Done:', 'Doing:X']],
  ])('moves a list %s', async (_label, name, position, expected) => {
    const { grace, ids, lists } = await newBoard();

    const response = await grace.request('PATCH', `/api/lists/${ids[name]}`, { position });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: ids[name],
      name,
      position: expected.findIndex((list) => list.startsWith(`${name}:`)),
    });
    expect(await lists()).toEqual(expected);
  });

  it('can come with a new name', async () => {
    const { ada, ids, lists } = await newBoard();

    await ada.request('PATCH', `/api/lists/${ids.Done}`, { name: 'Sent', position: 0 });

    expect(await lists()).toEqual(['Sent:', 'To do:AB', 'Doing:X']);
  });

  it.each([
    ['a negative position', -1],
    ['a position that is not a whole number', 0.5],
    ['a position that is text', '0'],
    ['a position that is null', null],
  ])('refuses %s', async (_label, position) => {
    const { ada, ids, lists } = await newBoard();

    expect((await ada.request('PATCH', `/api/lists/${ids.Done}`, { position })).status).toBe(400);
    expect(await lists()).toEqual(initial);
  });
});

describe('a list deletion', () => {
  it.each([
    ['To do', ['Doing:X', 'Done:']],
    ['Doing', ['To do:AB', 'Done:']],
    ['Done', ['To do:AB', 'Doing:X']],
  ])('of "%s" deletes its cards and leaves no gap', async (name, expected) => {
    const { grace, ids, lists, rows } = await newBoard();

    const response = await grace.request('DELETE', `/api/lists/${ids[name]}`);

    expect(response.status).toBe(204);
    expect(await lists()).toEqual(expected);
    expect(await rows()).toMatchObject({ lists: 2, cards: expected.join('').match(/[ABX]/g)!.length });
  });
});

describe('a list change on one board', () => {
  it.each([
    ['move', 'PATCH', { position: 2 }],
    ['deletion', 'DELETE', undefined],
  ] as const)('of the %s type leaves the positions of a different board', async (_type, method, body) => {
    const changed = await newBoard();
    const other = await newBoard();
    const positions = async () => (await other.read()).body.lists;
    const before = await positions();

    const response = await changed.ada.request(method, `/api/lists/${changed.ids['To do']}`, body);

    expect(response.status).toBeLessThan(300);
    expect(await positions()).toEqual(before);
  });
});

describe('a request that waits while its board is deleted', () => {
  it('gets 404, also a second deletion', async () => {
    const { ada, grace, board, ids, path, rows } = await newBoard();
    const card = `/api/cards/${ids.A}`;

    // Two groups, because one group cannot be larger than the pool of the server.
    const first = await server.queuedBehindLock(
      board.id,
      () => ada.request('DELETE', path),
      () => grace.request('POST', `${path}/lists`, { name: 'Late' }),
      () => grace.request('PATCH', `/api/lists/${ids['To do']}`, { position: 1 }),
      () => grace.request('DELETE', `/api/lists/${ids['To do']}`),
      () => grace.request('POST', `/api/lists/${ids.Done}/cards`, { title: 'Late' }),
      () => grace.request('PATCH', card, { title: 'Late' }),
      () => grace.request('POST', `${card}/move`, { listId: ids.Done, position: 0 }),
      () => grace.request('DELETE', card),
    );

    expect(first.map((r) => r.status)).toEqual([204, ...Array(7).fill(404)]);
    expect(await rows()).toEqual({ members: 0, lists: 0, cards: 0 });
  });

  it('gets 404 for an action of the owner and for a leave', async () => {
    const { ada, grace, board, path } = await newBoard();

    const responses = await server.queuedBehindLock(
      board.id,
      () => ada.request('DELETE', path),
      () => ada.request('PATCH', path, { name: 'Late' }),
      () => ada.request('POST', `${path}/members`, { email: grace.user.email }),
      () => ada.request('DELETE', `${path}/members/${grace.user.id}`),
      () => grace.request('DELETE', `${path}/members/${grace.user.id}`),
      () => ada.request('DELETE', path),
    );

    expect(responses.map((r) => r.status)).toEqual([204, 404, 404, 404, 404, 404]);
  });
});

describe('a request that waits while its list is deleted', () => {
  it('gets 404', async () => {
    const { ada, grace, board, ids, lists } = await newBoard();
    const list = `/api/lists/${ids['To do']}`;
    const card = `/api/cards/${ids.A}`;

    const responses = await server.queuedBehindLock(
      board.id,
      () => ada.request('DELETE', list),
      () => grace.request('PATCH', list, { name: 'Late' }),
      () => grace.request('PATCH', list, { position: 2 }),
      () => grace.request('POST', `${list}/cards`, { title: 'Late' }),
      () => grace.request('PATCH', card, { title: 'Late' }),
      () => grace.request('POST', `${card}/move`, { listId: ids.Done, position: 0 }),
      () => grace.request('DELETE', card),
      // A card of a different list cannot go into the deleted list.
      () => grace.request('POST', `/api/cards/${ids.X}/move`, { listId: ids['To do'], position: 0 }),
      () => grace.request('DELETE', list),
    );

    expect(responses.map((r) => r.status)).toEqual([204, ...Array(8).fill(404)]);
    expect(await lists()).toEqual(['Doing:X', 'Done:']);
  });
});

describe('list changes at the same time as other requests', () => {
  it('keep their order with card moves that wait', async () => {
    const { ada, grace, board, ids, lists } = await newBoard();

    const responses = await server.queuedBehindLock(
      board.id,
      () => ada.request('PATCH', `/api/lists/${ids.Done}`, { position: 0 }),
      () => grace.request('POST', `/api/cards/${ids.A}/move`, { listId: ids.Done, position: 0 }),
      () => ada.request('PATCH', `/api/lists/${ids['To do']}`, { position: 2 }),
      () => grace.request('POST', `/api/cards/${ids.X}/move`, { listId: ids['To do'], position: 0 }),
      () => ada.request('DELETE', `/api/lists/${ids.Doing}`),
      () => grace.request('POST', `/api/cards/${ids.B}/move`, { listId: ids.Done, position: 1 }),
    );

    expect(responses.map((r) => r.status)).toEqual([200, 200, 200, 200, 204, 200]);
    expect(await lists()).toEqual(['Done:AB', 'To do:X']);
  });

  it('leave no gap and lose no card when they arrive together', async () => {
    const { ada, grace, ids, lists } = await newBoard();
    const move = (card: string, list: string, position: number) =>
      grace.request('POST', `/api/cards/${ids[card]}/move`, { listId: ids[list], position });
    const place = (list: string, position: number) => ada.request('PATCH', `/api/lists/${ids[list]}`, { position });

    for (let round = 0; round < 5; round++) {
      const responses = await Promise.all([
        place('Done', 0),
        move('A', 'Doing', 0),
        place('To do', 2),
        move('X', 'Done', 0),
        place('Doing', 0),
        move('B', 'Doing', 9),
        move('A', 'To do', 0),
      ]);

      expect(responses.map((r) => r.status)).toEqual(Array(7).fill(200));
      const after = await lists();
      expect(after).toHaveLength(3);
      expect(after.map((list) => list.split(':')[1]).join('').split('').sort().join('')).toBe('ABX');
    }
  });

  it('leave no gap when two lists are deleted together', async () => {
    const { ada, grace, ids, lists } = await newBoard();

    const responses = await Promise.all([
      ada.request('DELETE', `/api/lists/${ids['To do']}`),
      grace.request('DELETE', `/api/lists/${ids.Doing}`),
      grace.request('PATCH', `/api/lists/${ids.Done}`, { position: 2 }),
    ]);

    expect(responses.map((r) => r.status)).toEqual([204, 204, 200]);
    expect(await lists()).toEqual(['Done:']);
  });
});
