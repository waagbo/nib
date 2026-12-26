import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, test } from 'vitest';
import { useApp } from './harness.js';

const webRoot = mkdtempSync(join(tmpdir(), 'taskboard-web-'));
writeFileSync(join(webRoot, 'index.html'), '<!doctype html>the app');
afterAll(() => rmSync(webRoot, { recursive: true }));

const { request, page } = useApp({ webRoot });

test.each(['/api', '/api/nothing', '/api/boards/1/nothing', '/api?x=1'])('%s answers a JSON 404', async (url) => {
  const response = await request('GET', url);

  expect(response.status).toBe(404);
  expect(response.body).toEqual({ error: 'not found' });
});

test.each(['/', '/boards/1', '/apiary'])('%s serves the web app', async (url) => {
  expect(await page(url)).toEqual({ status: 200, text: '<!doctype html>the app' });
});
