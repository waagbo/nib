import { expect, test, vi } from 'vitest';
import { useApp } from './harness.js';

const { signUp, database } = useApp();

test('a failure inside the server answers 500 without saying what happened', async () => {
  const ada = await signUp();
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await database()`drop table boards cascade`;

  const response = await ada.get('/api/boards');

  expect(response.status).toBe(500);
  expect(response.body).toEqual({ error: 'something went wrong' });
  expect(log).toHaveBeenCalledWith(expect.objectContaining({ message: expect.stringContaining('boards') }));
  log.mockRestore();
});
