import { createTestDatabase } from '../support/database.js'

export default async function removeTestDatabase() {
  await (await createTestDatabase('test_browser')).drop()
}
