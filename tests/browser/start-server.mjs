// Starts the built server on an empty schema of its own, so the tables the app uses are left alone.
import pg from 'pg'

const base = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL
const client = new pg.Client({ connectionString: base })
await client.connect()
await client.query('DROP SCHEMA IF EXISTS browser_test CASCADE')
await client.query('CREATE SCHEMA browser_test')
await client.end()

const url = new URL(base)
url.searchParams.set('options', '-c search_path=browser_test')
process.env.DATABASE_URL = url.toString()
await import('../../dist/server/index.js')
