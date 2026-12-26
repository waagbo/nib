import { createTestSchema } from '../database.ts';

export default async function teardown() {
  await (await createTestSchema('test_browser')).drop();
}
