import { randomBytes } from 'node:crypto'
import pg from 'pg'
import { afterAll } from 'vitest'
import { buildApp, type AppOptions } from '../../src/server/app.ts'

const baseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL
if (!baseUrl) throw new Error('Set TEST_DATABASE_URL or DATABASE_URL to a PostgreSQL database')

// Registered when a test file imports this: a hook added from inside another hook never runs.
const cleanups: (() => Promise<unknown>)[] = []
afterAll(async () => {
  // Last first, so an app is closed before its schema is dropped.
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup()
})

/** A schema of its own, so tests never touch the tables the app uses. */
export async function freshDatabase() {
  const schema = `test_${randomBytes(6).toString('hex')}`
  await query(`CREATE SCHEMA ${schema}`)
  const url = new URL(baseUrl!)
  url.searchParams.set('options', `-c search_path=${schema}`)
  cleanups.push(() => query(`DROP SCHEMA ${schema} CASCADE`))
  return url.toString()
}

async function query(sql: string) {
  const client = new pg.Client({ connectionString: baseUrl })
  await client.connect()
  try {
    await client.query(sql)
  } finally {
    await client.end()
  }
}

export async function startApp(options: Partial<AppOptions> = {}) {
  const databaseUrl = options.databaseUrl ?? (await freshDatabase())
  const app = await buildApp({ ...options, databaseUrl })
  cleanups.push(() => app.close())
  return app
}

export type App = Awaited<ReturnType<typeof startApp>>

let addresses = 0

/** One browser: it keeps its cookie and comes from its own address. */
export function client(app: App, address = `203.0.113.${++addresses % 250}`) {
  let cookie = ''
  async function send(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, body?: object) {
    const response = await app.inject({
      method,
      url,
      payload: body,
      headers: { 'x-forwarded-for': address, ...(cookie && { cookie }) },
    })
    const set = response.cookies.find((c) => c.name === 'session')
    if (set) cookie = set.value ? `session=${set.value}` : ''
    return {
      status: response.statusCode,
      body: response.body ? response.json() : undefined,
      headers: response.headers,
      setCookie: set,
    }
  }
  return {
    get: (url: string) => send('GET', url),
    post: (url: string, body?: object) => send('POST', url, body),
    patch: (url: string, body: object) => send('PATCH', url, body),
    delete: (url: string) => send('DELETE', url),
    get cookie() {
      return cookie
    },
    set cookie(value: string) {
      cookie = value
    },
  }
}

export type Client = ReturnType<typeof client>

let people = 0

export async function signedUp(app: App, name = 'Ada') {
  const email = `${name.toLowerCase()}${++people}@example.com`
  const browser = client(app)
  const response = await browser.post('/api/signup', { name, email, password: 'correct horse' })
  if (response.status !== 201) throw new Error(`signup failed: ${response.status}`)
  return Object.assign(browser, { user: response.body as { id: number; name: string; email: string } })
}
