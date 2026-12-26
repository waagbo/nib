import { once } from 'node:events';
import { connect } from 'node:net';
import { expect, test } from '@playwright/test';
import { createDatabase } from '../support/database.js';
import { startServer } from '../support/server.js';

test('npm start serves the app on port 3000 when PORT is unset, also a second time', async ({ page }) => {
  const database = await createDatabase();
  try {
    let server = await startServer({ DATABASE_URL: database.url });
    try {
      expect(server.url).toBe('http://localhost:3000');
      await page.goto(server.url);
      await page.getByRole('button', { name: 'Create an account' }).click();
      await page.getByLabel('Name').fill('Ada');
      await page.getByLabel('Email').fill('ada@example.com');
      await page.getByLabel('Password').fill('correct horse');
      await page.getByRole('button', { name: 'Sign up' }).click();
      await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();

      // A browser may hold a connection it has not used yet. Stopping must not wait for it.
      const idle = connect(3000, 'localhost').on('error', () => {});
      await once(idle, 'connect');
      const stopping = Date.now();
      await server.stop();
      expect(Date.now() - stopping).toBeLessThan(10_000);
      idle.destroy();
      server = await startServer({ DATABASE_URL: database.url });

      // The tables were there already, and the account and session with them.
      await page.reload();
      await expect(page.getByRole('heading', { name: 'My boards' })).toBeVisible();
    } finally {
      await server.stop();
    }
  } finally {
    await database.drop();
  }
});
