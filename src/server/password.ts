import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await derive(password, salt, 64)
  return `${salt.toString('base64')}:${key.toString('base64')}`
}

export async function verifyPassword(password: string, stored: string) {
  const [salt, key] = stored.split(':').map((part) => Buffer.from(part, 'base64'))
  return timingSafeEqual(await derive(password, salt, key.length), key)
}
