import { expect, test } from 'vitest';
import { connect, migrate } from '../../src/server/db.js';
import { createTestSchema } from '../database.js';

test('the server prepares its tables, and starting again keeps what is in them', async () => {
  const schema = await createTestSchema();
  const first = connect(schema.url);
  const second = connect(schema.url);
  try {
    await Promise.all([migrate(first), migrate(second)]);
    await first`insert into users (name, email, password_hash) values ('Ada', 'ada@example.com', 'x')`;

    await migrate(second);

    expect(await second`select name from users`).toEqual([{ name: 'Ada' }]);
  } finally {
    await first.end();
    await second.end();
    await schema.drop();
  }
});
