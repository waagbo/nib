import { freshDatabase, testDatabaseUrl } from '../database.ts';

export default async function setup() {
  await freshDatabase(testDatabaseUrl('test'));
}
