import { describe, expect, test } from 'vitest';
import { useApp } from './helpers.ts';

const { client, signedUp } = useApp();

/** Ada's Board with the Member Bo, the Lists A, B and C, and one Card in List A. */
async function team() {
  const ada = await signedUp('Ada');
  const bo = await signedUp('Bo');
  const board = (await ada.request('POST', '/api/boards', { name: 'Team' })).body;
  await ada.request('POST', `/api/boards/${board.id}/members`, { email: bo.user.email });
  const lists: Record<string, { id: number; name: string; position: number }> = {};
  for (const name of ['A', 'B', 'C']) {
    lists[name] = (await ada.request('POST', `/api/boards/${board.id}/lists`, { name })).body;
  }
  const card = (await ada.request('POST', `/api/lists/${lists.A.id}/cards`, { title: 'Card' })).body;
  const get = async () => (await ada.request('GET', `/api/boards/${board.id}`)).body;
  return { ada, bo, board, lists, card, get };
}

describe('the name of a Board', () => {
  test('the Owner renames a Board', async () => {
    const { ada, board, get } = await team();
    expect(await ada.request('PATCH', `/api/boards/${board.id}`, { name: '  Launch ' }))
      .toMatchObject({ status: 200, body: { ...board, name: 'Launch' } });
    expect((await get()).name).toBe('Launch');
  });

  test('a new name obeys the limits of a name at creation', async () => {
    const { ada, board, get } = await team();
    const rename = async (name: unknown) => (await ada.request('PATCH', `/api/boards/${board.id}`, { name })).status;
    expect(await rename('x'.repeat(100))).toBe(200);
    for (const bad of ['x'.repeat(101), '', '   ', 'a\u0000', 5, null, undefined]) {
      expect(await rename(bad), String(bad)).toBe(400);
    }
    expect((await get()).name).toBe('x'.repeat(100));
  });

  test('a Member who is not the Owner gets 403, and a User who is not a Member gets 404', async () => {
    const { bo, board, get } = await team();
    const eve = await signedUp('Eve');
    expect((await bo.request('PATCH', `/api/boards/${board.id}`, { name: 'Mine' })).status).toBe(403);
    expect((await eve.request('PATCH', `/api/boards/${board.id}`, { name: 'Mine' })).status).toBe(404);
    expect((await get()).name).toBe('Team');
  });
});

describe('the deletion of a Board', () => {
  test('the Owner deletes a Board, and its Lists, Cards and Members go with it', async () => {
    const { ada, bo, board, lists, card } = await team();
    const other = (await ada.request('POST', '/api/boards', { name: 'Other' })).body;
    expect((await ada.request('DELETE', `/api/boards/${board.id}`)).status).toBe(204);

    expect((await ada.request('GET', '/api/boards')).body).toEqual([other]);
    expect((await bo.request('GET', '/api/boards')).body).toEqual([]);
    expect((await ada.request('GET', `/api/boards/${board.id}`)).status).toBe(404);
    expect((await ada.request('PATCH', `/api/lists/${lists.A.id}`, { name: 'x' })).status).toBe(404);
    expect((await ada.request('PATCH', `/api/cards/${card.id}`, { title: 'x' })).status).toBe(404);
    expect((await ada.request('DELETE', `/api/boards/${board.id}`)).status).toBe(404);
  });

  test('a Member who is not the Owner gets 403, and a User who is not a Member gets 404', async () => {
    const { bo, board, get } = await team();
    const eve = await signedUp('Eve');
    expect((await bo.request('DELETE', `/api/boards/${board.id}`)).status).toBe(403);
    expect((await eve.request('DELETE', `/api/boards/${board.id}`)).status).toBe(404);
    expect((await get()).lists).toHaveLength(3);
  });

  test('changes at the same time as the deletion get an answer, not an error', async () => {
    for (let round = 0; round < 5; round++) {
      const { ada, bo, board, lists, card } = await team();
      const results = await Promise.all([
        ada.request('DELETE', `/api/boards/${board.id}`),
        bo.request('POST', `/api/boards/${board.id}/lists`, { name: 'New' }),
        bo.request('POST', `/api/lists/${lists.A.id}/cards`, { title: 'New' }),
        bo.request('POST', `/api/cards/${card.id}/move`, { listId: lists.B.id, position: 0 }),
        bo.request('PATCH', `/api/lists/${lists.C.id}`, { position: 0 }),
      ]);
      expect(results[0].status).toBe(204);
      for (const { status } of results.slice(1)) expect([200, 201, 404]).toContain(status);
    }
  });
});

/** The Lists in their order. It also makes sure that the positions have no gaps. */
function names(board: { lists: { name: string; position: number }[] }) {
  expect(board.lists.map((l) => l.position)).toEqual(board.lists.map((_, i) => i));
  return board.lists.map((l) => l.name).join('');
}

describe('a change of a List', () => {
  test('each Member renames a List', async () => {
    const { bo, lists, get } = await team();
    expect(await bo.request('PATCH', `/api/lists/${lists.B.id}`, { name: ' Doing ' }))
      .toMatchObject({ status: 200, body: { id: lists.B.id, name: 'Doing', position: 1 } });
    expect(names(await get())).toBe('ADoingC');
  });

  test('a Member moves a List left and right, and the others make room', async () => {
    const { bo, lists, get } = await team();
    const move = (name: string, position: number) => bo.request('PATCH', `/api/lists/${lists[name].id}`, { position });
    expect(await move('C', 0)).toMatchObject({ status: 200, body: { name: 'C', position: 0 } });
    expect(names(await get())).toBe('CAB');
    await move('C', 1);
    expect(names(await get())).toBe('ACB');
    await move('A', 2);
    expect(names(await get())).toBe('CBA');
  });

  test('a position after the end puts the List last', async () => {
    const { ada, lists, get } = await team();
    const move = (position: number) => ada.request('PATCH', `/api/lists/${lists.A.id}`, { position });
    expect((await move(2)).body.position).toBe(2);
    expect((await move(3)).body.position).toBe(2);
    expect((await move(1e12)).body.position).toBe(2);
    expect(names(await get())).toBe('BCA');
  });

  test('accepts a name and a position together, or neither', async () => {
    const { ada, lists, get } = await team();
    const change = (body: object) => ada.request('PATCH', `/api/lists/${lists.C.id}`, body);
    expect(await change({ name: 'Z', position: 0 })).toMatchObject({ status: 200, body: { name: 'Z', position: 0 } });
    expect(await change({})).toMatchObject({ status: 200, body: { name: 'Z', position: 0 } });
    expect(names(await get())).toBe('ZAB');
  });

  test('refuses a bad name or position, and then changes nothing', async () => {
    const { ada, lists, get } = await team();
    const status = async (body: object) => (await ada.request('PATCH', `/api/lists/${lists.C.id}`, body)).status;
    expect(await status({ name: 'x'.repeat(100) })).toBe(200);
    for (const bad of [
      { name: 'x'.repeat(101) }, { name: ' ' }, { name: 'a\u0000' }, { name: null }, { name: 5 },
      { position: -1 }, { position: 0.5 }, { position: '0' }, { position: null },
      { name: 'y', position: -1 }, { name: '', position: 0 },
    ]) {
      expect(await status(bad), JSON.stringify(bad)).toBe(400);
    }
    expect(names(await get())).toBe(`AB${'x'.repeat(100)}`);
  });
});

describe('the deletion of a List', () => {
  test('a Member deletes a List with its Cards, and the other Lists close the gap', async () => {
    const { ada, bo, lists, card, get } = await team();
    expect((await bo.request('DELETE', `/api/lists/${lists.A.id}`)).status).toBe(204);
    expect(names(await get())).toBe('BC');
    expect((await ada.request('PATCH', `/api/cards/${card.id}`, { title: 'x' })).status).toBe(404);
    expect((await bo.request('DELETE', `/api/lists/${lists.A.id}`)).status).toBe(404);
    expect(names(await get())).toBe('BC');
  });

  test('moves and deletions of Lists at the same time leave no gaps', async () => {
    for (let round = 0; round < 10; round++) {
      const { ada, bo, board, lists, get } = await team();
      const move = (name: string, position: number) => ada.request('PATCH', `/api/lists/${lists[name].id}`, { position });
      const results = await Promise.all([
        move('C', 0), bo.request('DELETE', `/api/lists/${lists.B.id}`), move('A', 2),
        ada.request('POST', `/api/boards/${board.id}/lists`, { name: 'D' }), move('C', round % 4),
      ]);
      expect(results.map((r) => r.status)).toEqual([200, 204, 200, 201, 200]);
      // names() fails on a gap or a double position.
      expect(names(await get()).split('').sort().join('')).toBe('ACD');
    }
  });

  test('a new or a moved Card for a List that was deleted at the same time gets 404', async () => {
    for (let round = 0; round < 10; round++) {
      const { ada, bo, lists, card, get } = await team();
      const results = await Promise.all([
        ada.request('DELETE', `/api/lists/${lists.B.id}`),
        bo.request('POST', `/api/lists/${lists.B.id}/cards`, { title: 'New' }),
        bo.request('POST', `/api/cards/${card.id}/move`, { listId: lists.B.id, position: 0 }),
        bo.request('POST', `/api/lists/${lists.B.id}/cards`, { title: 'New', assigneeId: bo.user.id }),
      ]);
      expect(results[0].status).toBe(204);
      expect([201, 404]).toContain(results[1].status);
      expect([200, 404]).toContain(results[2].status);
      expect([201, 404]).toContain(results[3].status);
      expect(names(await get())).toBe('AC');
    }
  });
});

describe('access to the changes of Boards and Lists', () => {
  test('a User who is not a Member gets 404 for a change or a deletion of a List', async () => {
    const { lists, get } = await team();
    const eve = await signedUp('Eve');
    expect((await eve.request('PATCH', `/api/lists/${lists.A.id}`, { name: 'x' })).status).toBe(404);
    expect((await eve.request('PATCH', `/api/lists/${lists.A.id}`, {})).status).toBe(404);
    expect((await eve.request('DELETE', `/api/lists/${lists.A.id}`)).status).toBe(404);
    expect(names(await get())).toBe('ABC');
  });

  test('an identifier that does not exist, or is not a number, gets 404', async () => {
    const { ada } = await team();
    for (const id of ['0', 'abc', '2147483647', '2147483648']) {
      for (const [method, url] of [['PATCH', 'boards'], ['DELETE', 'boards'], ['PATCH', 'lists'], ['DELETE', 'lists']] as const) {
        const body = method === 'PATCH' ? { name: 'x' } : undefined;
        expect((await ada.request(method, `/api/${url}/${id}`, body)).status, `${method} ${url} ${id}`).toBe(404);
      }
    }
  });

  test('a request without a session gets 401, also with an incorrect body', async () => {
    for (const url of ['/api/boards/1', '/api/lists/1']) {
      expect((await client().request('PATCH', url, { name: 'x' })).status).toBe(401);
      expect((await client().request('PATCH', url, { name: 5 })).status).toBe(401);
      expect((await client().request('DELETE', url)).status).toBe(401);
    }
  });
});
