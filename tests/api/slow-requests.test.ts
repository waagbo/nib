import { request } from 'node:http';
import net from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { signedUp, startApp } from './helpers.js';

let app: Awaited<ReturnType<typeof startApp>>;
beforeAll(async () => {
  app = await startApp();
});
afterAll(() => app.close());

describe('a request body that is slow', () => {
  it('does not count as database time', async () => {
    const ada = await signedUp(app.url);
    const body = JSON.stringify({ name: 'Slow' });
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const sending = request(`${app.url}/api/boards`, {
        method: 'POST',
        headers: { cookie: ada.cookie, 'content-type': 'application/json', 'content-length': body.length },
      });
      sending.on('response', (response) => {
        response.resume();
        resolve(response.statusCode);
      });
      sending.on('error', reject);
      sending.flushHeaders();
      setTimeout(() => sending.end(body), 5500);
    });
    expect(status).toBe(201);
  });

  it('is given up when it never arrives', async () => {
    const { hostname, port } = new URL(app.url);
    const socket = net.connect(Number(port), hostname);
    let answer = '';
    socket.on('data', (chunk) => (answer += chunk));
    socket.on('error', () => {});
    const started = Date.now();
    socket.write('POST /api/login HTTP/1.1\r\nhost: x\r\ncontent-type: application/json\r\ncontent-length: 50\r\n\r\n');
    await new Promise((resolve) => socket.on('close', resolve));
    expect(answer).toContain('408');
    expect(Date.now() - started).toBeGreaterThanOrEqual(9_900);
  }, 15_000);
});
