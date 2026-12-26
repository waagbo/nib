/** What the server takes as a request, and what every answer says to the browser. */
import { copyFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boardWith, signedUp, startApp } from './helpers.js';

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

const LIMIT = 64 * 1024;
/** A JSON body of exactly `bytes` bytes, padded with spaces. */
const bodyOf = (bytes: number, fields: object) => JSON.stringify(fields).padEnd(bytes, ' ');

describe('a body that is not JSON', () => {
  it.each([
    ['plain text', 'text/plain'],
    ['a form', 'application/x-www-form-urlencoded'],
    ['a file upload', 'multipart/form-data; boundary=x'],
    ['XML', 'application/xml'],
    ['a type that only starts like JSON', 'application/jsonx'],
    ['no type at all', ''],
  ])('gets 415: %s', async (_, type) => {
    const ada = await signedUp(app.url);
    const answer = await ada.send('POST', '/api/boards', '{"name":"Work"}', { 'content-type': type });
    expect(answer).toMatchObject({ status: 415, body: { error: expect.any(String) } });
    expect((await ada.send('GET', '/api/boards')).body).toEqual([]);
  });

  it('gets 415 also where no body is needed, and before anyone is logged in', async () => {
    const ada = await signedUp(app.url);
    const form = { 'content-type': 'application/x-www-form-urlencoded' };
    expect((await ada.send('POST', '/api/logout', 'a=b', form)).status).toBe(415);
    expect((await ada.send('GET', '/api/me')).status).toBe(200);
    const login = await ada.send('POST', '/api/login', 'email=a%40b&password=x', form);
    expect(login.status).toBe(415);
  });

  it('is told apart from JSON that names its character set', async () => {
    const ada = await signedUp(app.url);
    const type = { 'content-type': 'application/json; charset=utf-8' };
    expect((await ada.send('POST', '/api/boards', '{"name":"Work"}', type)).status).toBe(201);
  });
});

describe('the body limit', () => {
  it('takes 64 KB, and refuses one byte more', async () => {
    const ada = await signedUp(app.url);
    expect((await ada.send('POST', '/api/boards', bodyOf(LIMIT, { name: 'Work' }))).status).toBe(201);
    const refused = await ada.send('POST', '/api/boards', bodyOf(LIMIT + 1, { name: 'Work' }));
    expect(refused).toMatchObject({ status: 413, body: { error: expect.any(String) } });
    expect((await ada.send('GET', '/api/boards')).body).toHaveLength(1);
  });

  it('holds a card with every field at its longest and escaped as badly as JSON.stringify does', async () => {
    const ada = await signedUp(app.url);
    const board = await boardWith(ada, { 'To do': [] });
    // JSON.stringify writes a control character as six bytes, such as \u0001, its most for one character. Other
    // clients may write more: an emoji as two such escapes, which is twelve.
    const fields = {
      title: '\u0001'.repeat(200),
      description: '\u0001'.repeat(10_000),
      dueDate: '2027-03-01',
      assigneeId: ada.id,
    };
    expect(JSON.stringify(fields).length).toBeGreaterThan(60_000);
    const card = await ada.send('POST', `/api/lists/${board.lists[0]}/cards`, fields);
    expect(card).toMatchObject({ status: 201, body: fields });
    expect((await ada.send('PATCH', `/api/cards/${card.body.id}`, fields)).status).toBe(200);
  });
});

describe('the Content Security Policy', () => {
  const policy =
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; " +
    "base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

  it.each([
    ['an answer', '/api/me'],
    ['an unknown path of the API', '/api/nothing'],
    ['an address that cannot be read', '/api/boards/%'],
    ['nothing at all', '/nothing', 'DELETE'],
  ])('comes with %s', async (_, path, method = 'GET') => {
    const answer = await fetch(app.url + path, { method });
    expect(answer.headers.get('content-security-policy')).toBe(policy);
    expect(answer.headers.get('x-content-type-options')).toBe('nosniff');
  });

  describe('on the screens of the web app', () => {
    let screens: Awaited<ReturnType<typeof startApp>>;
    let webRoot: string;
    beforeAll(async () => {
      // A web app as a build leaves it, with the source page, so that no build is needed first.
      webRoot = await mkdtemp(path.join(tmpdir(), 'taskboard-web-'));
      await copyFile(fileURLToPath(new URL('../../src/web/index.html', import.meta.url)), path.join(webRoot, 'index.html'));
      await mkdir(path.join(webRoot, 'assets'));
      await writeFile(path.join(webRoot, 'assets', 'app.js'), 'export {};');
      screens = await startApp(undefined, { webRoot });
    });
    afterAll(async () => {
      await screens.close();
      await rm(webRoot, { recursive: true });
    });

    it('serves the files of the build under the same policy', async () => {
      const answer = await fetch(`${screens.url}/assets/app.js`);
      expect(await answer.text()).toBe('export {};');
      expect(answer.headers.get('content-security-policy')).toBe(policy);
    });

    it.each(['/', '/index.html', '/login', '/boards/1', '/assets/nothing.js'])(
      'names a new nonce for the styles on each load of %s, and tells the page',
      async (path) => {
        const load = async () => {
          const answer = await fetch(screens.url + path);
          expect(answer.status).toBe(200);
          expect(answer.headers.get('cache-control')).toBe('no-store');
          const nonce = /style-src 'self' 'nonce-([\w+/=]{24})'/.exec(answer.headers.get('content-security-policy')!)![1]!;
          expect(answer.headers.get('content-security-policy')).toBe(
            policy.replace("style-src 'self'", `style-src 'self' 'nonce-${nonce}'`),
          );
          expect(await answer.text()).toContain(`<meta name="csp-nonce" content="${nonce}" />`);
          return nonce;
        };
        expect(await load()).not.toBe(await load());
      },
    );

    it('answers HEAD', async () => {
      expect((await fetch(screens.url, { method: 'HEAD' })).status).toBe(200);
    });
  });
});
