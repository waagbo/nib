import { emptySchema } from '../schema.js';

export default async function teardown() {
  await (await emptySchema('test_e2e')).drop();
}
