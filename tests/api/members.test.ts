import { describe, expect, test } from 'vitest';
import type { BoardContents } from '../../src/shared/types.js';
import { useApp } from './harness.js';

const { signUp, database } = useApp();

/** Ada's board, and Grace, who has signed up but is not yet on it. */
async function setUp() {
  const ada = await signUp('Ada');
  const grace = await signUp('Grace');
  const board = (await ada.post('/api/boards', { name: 'Release' })).body;
  const members = `/api/boards/${board.id}/members`;
  const contents = async (): Promise<BoardContents> => (await ada.get(`/api/boards/${board.id}`)).body;
  return { ada, grace, board, members, contents };
}

describe('inviting', () => {
  test('by email, in any letter case, makes the user a member', async () => {
    const { ada, grace, board, members, contents } = await setUp();

    const response = await ada.post(members, { email: ` ${grace.user.email.toUpperCase()} ` });

    expect(response.status).toBe(201);
    expect(response.body).toEqual(grace.user);
    expect((await grace.get('/api/boards')).body).toEqual([board]);
    expect((await contents()).members).toEqual([ada.user, grace.user]);
  });

  test('an email nobody signed up with answers 404', async () => {
    const { ada, members, contents } = await setUp();

    const response = await ada.post(members, { email: 'nobody@example.com' });

    expect(response).toMatchObject({ status: 404, body: { error: 'no user with that email' } });
    expect((await contents()).members).toEqual([ada.user]);
  });

  test('someone who is already a member, the owner too, is refused and changes nothing', async () => {
    const { ada, grace, members, contents } = await setUp();
    await ada.post(members, { email: grace.user.email });

    for (const { email } of [grace.user, ada.user]) {
      const response = await ada.post(members, { email });

      expect(response).toMatchObject({ status: 409, body: { error: 'that user is already a member' } });
    }
    expect((await contents()).members).toEqual([ada.user, grace.user]);
  });

  test('the same person many times at once succeeds only once', async () => {
    const { ada, grace, members, contents } = await setUp();

    const responses = await Promise.all(Array.from({ length: 8 }, () => ada.post(members, { email: grace.user.email })));

    expect(responses.map((response) => response.status).sort()).toEqual([201, ...Array(7).fill(409)]);
    expect((await contents()).members).toEqual([ada.user, grace.user]);
  });

  test.each([
    ['no email', {}],
    ['a number', { email: 5 }],
    ['a NUL', { email: 'a\u0000@example.com' }],
  ])('with %s is refused', async (_, body) => {
    const { ada, members } = await setUp();

    expect((await ada.post(members, body)).status).toBe(400);
  });

  test('by a member who is not the owner answers 403, whatever the body', async () => {
    const { ada, grace, members, contents } = await setUp();
    const linus = await signUp('Linus');
    await ada.post(members, { email: grace.user.email });

    for (const body of [{ email: linus.user.email }, {}]) {
      const response = await grace.post(members, body);

      expect(response).toMatchObject({ status: 403, body: { error: 'only the owner can do that' } });
    }
    expect((await contents()).members).toEqual([ada.user, grace.user]);
  });
});

/** `setUp`, with Grace on the board. */
async function shared() {
  const all = await setUp();
  await all.ada.post(all.members, { email: all.grace.user.email });
  const of = (user: { id: number }) => `${all.members}/${user.id}`;
  return { ...all, of };
}

async function addListAndCard(client: Awaited<ReturnType<typeof signUp>>, boardId: number) {
  const list = (await client.post(`/api/boards/${boardId}/lists`, { name: 'To do' })).body;
  const card = (await client.post(`/api/lists/${list.id}/cards`, { title: 'Notes' })).body;
  return { list, card };
}

describe('a member who is not the owner', () => {
  test('does everything with lists and cards', async () => {
    const { grace, board, contents } = await shared();

    const { list, card } = await addListAndCard(grace, board.id);
    const done = (await grace.post(`/api/boards/${board.id}/lists`, { name: 'Done' })).body;
    const moved = await grace.post(`/api/cards/${card.id}/move`, { listId: done.id, position: 0 });

    expect(moved.status).toBe(200);
    expect((await contents()).lists).toEqual([
      { ...list, cards: [] },
      { ...done, cards: [moved.body] },
    ]);
  });
});

describe('removing a member', () => {
  test.each(['removed by the owner', 'leaving'])('%s answers 204 and shuts them out at once', async (how) => {
    const { ada, grace, board, of, contents } = await shared();
    const { list, card } = await addListAndCard(grace, board.id);

    const response = await (how === 'leaving' ? grace : ada).delete(of(grace.user));

    expect(response).toMatchObject({ status: 204, body: undefined });
    expect((await contents()).members).toEqual([ada.user]);
    expect((await grace.get('/api/boards')).body).toEqual([]);
    for (const request of [
      grace.get(`/api/boards/${board.id}`),
      grace.post(`/api/boards/${board.id}/lists`, { name: 'Again' }),
      grace.post(`/api/lists/${list.id}/cards`, { title: 'Again' }),
      grace.post(`/api/cards/${card.id}/move`, { listId: list.id, position: 0 }),
    ]) {
      expect((await request).status).toBe(404);
    }
  });

  // No request can assign a card yet, so the tests set the assignee in the database.
  test('unassigns their cards on that board, and no others', async () => {
    const { ada, grace, board, of, contents } = await shared();
    const other = (await grace.post('/api/boards', { name: 'Other' })).body;
    await grace.post(`/api/boards/${other.id}/members`, { email: ada.user.email });
    const here = (await addListAndCard(ada, board.id)).card;
    const adas = (await ada.post(`/api/lists/${here.listId}/cards`, { title: 'Ada’s' })).body;
    const elsewhere = (await addListAndCard(grace, other.id)).card;
    const sql = database();
    await sql`update cards set assignee_id = ${grace.user.id} where id in ${sql([here.id, elsewhere.id])}`;
    await sql`update cards set assignee_id = ${ada.user.id} where id = ${adas.id}`;

    await ada.delete(of(grace.user));

    expect((await contents()).lists[0]!.cards.map((card) => card.assigneeId)).toEqual([null, ada.user.id]);
    const theirs: BoardContents = (await grace.get(`/api/boards/${other.id}`)).body;
    expect(theirs.lists[0]!.cards[0]!.assigneeId).toBe(grace.user.id);
  });

  // Only the owner may remove others, so leaving and being removed are one request.
  test('the owner can neither leave nor be removed', async () => {
    const { ada, of, contents } = await shared();

    const response = await ada.delete(of(ada.user));

    expect(response).toMatchObject({ status: 409, body: { error: 'the owner cannot leave or be removed' } });
    expect((await contents()).members).toHaveLength(2);
  });

  test('a member removing anyone else, the owner or a stranger too, answers 403', async () => {
    const { ada, grace, members, of, contents } = await shared();
    const linus = await signUp('Linus');
    await ada.post(members, { email: linus.user.email });
    const stranger = await signUp();

    for (const url of [of(linus.user), of(ada.user), of(stranger.user), `${members}/999999`, `${members}/abc`]) {
      const response = await grace.delete(url);

      expect(response).toMatchObject({ status: 403, body: { error: 'only the owner can do that' } });
    }
    expect((await contents()).members).toHaveLength(3);
  });

  test('someone who is not a member of the board answers 404', async () => {
    const { ada, grace, members, of, contents } = await shared();
    const stranger = await signUp();
    await ada.delete(of(grace.user));

    for (const id of [grace.user.id, stranger.user.id, 0, 999999, 2147483647, 2147483648, 99999999999, -1, 1.5, 'abc']) {
      const response = await ada.delete(`${members}/${id}`);

      expect(response).toMatchObject({ status: 404, body: { error: 'no such member' } });
    }
    expect((await contents()).members).toEqual([ada.user]);
  });

  test('many times at once succeeds only once', async () => {
    const { ada, grace, of } = await shared();

    const responses = await Promise.all([ada, grace, ada, grace].map((client) => client.delete(of(grace.user))));

    const statuses = responses.map((response) => response.status).sort();
    expect(statuses[0]).toBe(204);
    // 404 whether Grace is refused the board or the owner finds them gone.
    expect(statuses.slice(1)).toEqual([404, 404, 404]);
  });

  test.each(['add a list', 'add a card', 'move a card'])(
    'while they %s, after access was first checked, refuses the change',
    async (what) => {
      const { grace, board, contents } = await shared();
      const { list, card } = await addListAndCard(grace, board.id);
      const before = await contents();
      const sql = database();
      let pending: ReturnType<typeof grace.post>;

      // Holds the board as a removal does, and removes Grace once their request waits its turn.
      await sql.begin(async (tx) => {
        const [holder] = await tx`select pg_backend_pid() as pid from boards where id = ${board.id} for no key update`;
        pending = {
          'add a list': () => grace.post(`/api/boards/${board.id}/lists`, { name: 'Late' }),
          'add a card': () => grace.post(`/api/lists/${list.id}/cards`, { title: 'Late' }),
          'move a card': () => grace.post(`/api/cards/${card.id}/move`, { listId: list.id, position: 0 }),
        }[what]!();
        await expect
          .poll(async () => (await sql`select from pg_stat_activity where ${holder!.pid} = any(pg_blocking_pids(pid))`).count)
          .toBe(1);
        await tx`delete from members where board_id = ${board.id} and user_id = ${grace.user.id}`;
      });

      expect((await pending!).status).toBe(404);
      expect((await contents()).lists).toEqual(before.lists);
    },
  );

  test('waits for a change already under way on the board', async () => {
    const { ada, grace, board, of } = await shared();
    const sql = database();
    let pending: ReturnType<typeof ada.delete>;

    await sql.begin(async (tx) => {
      const [holder] = await tx`select pg_backend_pid() as pid from boards where id = ${board.id} for no key update`;
      pending = ada.delete(of(grace.user));
      await expect
        .poll(async () => (await sql`select from pg_stat_activity where ${holder!.pid} = any(pg_blocking_pids(pid))`).count)
        .toBe(1);
    });

    expect((await pending!).status).toBe(204);
  });
});
