import { sql, type Kysely } from 'kysely';
import type { Migration } from 'kysely/migration';

export const migrations: Record<string, Migration> = {
  '001_accounts': {
    async up(db: Kysely<any>) {
      await db.schema.createTable('users')
        .addColumn('id', 'integer', (c) => c.primaryKey().generatedAlwaysAsIdentity())
        .addColumn('name', 'varchar(100)', (c) => c.notNull())
        .addColumn('email', 'varchar(254)', (c) => c.notNull().unique())
        .addColumn('password_hash', 'text', (c) => c.notNull())
        .execute();
      await db.schema.createTable('sessions')
        .addColumn('id_hash', 'text', (c) => c.primaryKey())
        .addColumn('user_id', 'integer', (c) => c.notNull().references('users.id').onDelete('cascade'))
        .addColumn('expires_at', sql`timestamptz`, (c) => c.notNull())
        .execute();
    },
  },
  '002_boards': {
    async up(db: Kysely<any>) {
      const id = (table: string) => db.schema.createTable(table)
        .addColumn('id', 'integer', (c) => c.primaryKey().generatedAlwaysAsIdentity());
      const parent = (c: any, column: string) => c.notNull().references(column).onDelete('cascade');

      await id('boards')
        .addColumn('name', 'varchar(100)', (c) => c.notNull())
        .addColumn('owner_id', 'integer', (c) => c.notNull().references('users.id'))
        .execute();
      await db.schema.createTable('members')
        .addColumn('board_id', 'integer', (c) => parent(c, 'boards.id'))
        .addColumn('user_id', 'integer', (c) => parent(c, 'users.id'))
        .addPrimaryKeyConstraint('members_pkey', ['board_id', 'user_id'])
        .execute();
      await id('lists')
        .addColumn('board_id', 'integer', (c) => parent(c, 'boards.id'))
        .addColumn('name', 'varchar(100)', (c) => c.notNull())
        .addColumn('position', 'integer', (c) => c.notNull())
        .execute();
      await id('cards')
        .addColumn('list_id', 'integer', (c) => parent(c, 'lists.id'))
        .addColumn('title', 'varchar(200)', (c) => c.notNull())
        .addColumn('position', 'integer', (c) => c.notNull())
        .execute();
      // The check is at commit, because a move changes many positions one by one.
      await sql`ALTER TABLE lists ADD CONSTRAINT lists_position UNIQUE (board_id, position)
        DEFERRABLE INITIALLY DEFERRED`.execute(db);
      await sql`ALTER TABLE cards ADD CONSTRAINT cards_position UNIQUE (list_id, position)
        DEFERRABLE INITIALLY DEFERRED`.execute(db);
    },
  },
  '003_card_details': {
    async up(db: Kysely<any>) {
      await db.schema.alterTable('cards')
        .addColumn('description', 'varchar(10000)', (c) => c.notNull().defaultTo(''))
        .addColumn('due_date', 'date')
        .execute();
    },
  },
  '004_assignee': {
    async up(db: Kysely<any>) {
      await db.schema.alterTable('cards')
        .addColumn('assignee_id', 'integer', (c) => c.references('users.id').onDelete('set null'))
        .execute();
    },
  },
};
