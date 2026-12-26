// The built app, as `npm start` runs it, on a database emptied for this run.
import { createTestDatabase } from '../support/database.js'

const database = await createTestDatabase('test_browser')
process.env.DATABASE_URL = database.url

const built = new URL('../../dist/server/main.js', import.meta.url)
await import(built.href)
