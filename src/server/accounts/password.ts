import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt) as (password: string, salt: Buffer, length: number) => Promise<Buffer>;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, 64);
  return `${salt.toString("base64")}:${key.toString("base64")}`;
}

let nobody: Promise<string> | undefined;

/**
 * Without a stored hash it is false, after as long as a real check takes, so
 * that the time of an answer does not tell whether an email has an account.
 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const [salt, key] = (stored ?? (await (nobody ??= hashPassword("")))).split(":") as [string, string];
  const expected = Buffer.from(key, "base64");
  const actual = await derive(password, Buffer.from(salt, "base64"), expected.length);
  return timingSafeEqual(actual, expected) && stored !== null;
}
