import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const cost = { N: 2 ** 15, r: 8, p: 3 };
const keyLength = 32;
const maxmem = 64 * 1024 * 1024;

function derive(password: string, salt: Buffer, options: ScryptOptions) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, key) => (error ? reject(error) : resolve(key)));
  });
}

/** The result holds the cost values, so that a later login can use them. */
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const key = await derive(password, salt, { ...cost, maxmem });
  return ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64'), key.toString('base64')].join('$');
}

let decoy: Promise<string> | undefined;

/**
 * Without a stored hash, the answer is false. It takes the same time as for a
 * wrong password, so the time does not tell if a user has the email address.
 */
export async function verifyPassword(password: string, stored: string | undefined) {
  decoy ??= hashPassword(randomBytes(16).toString('base64'));
  const [, N, r, p, salt, key] = (stored ?? (await decoy)).split('$');
  const options = { N: Number(N), r: Number(r), p: Number(p), maxmem };
  const actual = await derive(password, Buffer.from(salt!, 'base64'), options);
  return timingSafeEqual(actual, Buffer.from(key!, 'base64')) && stored !== undefined;
}
