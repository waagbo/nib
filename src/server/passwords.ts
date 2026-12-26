import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

const derive = (password: string, salt: Buffer, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, 32, options, (error, key) => (error ? reject(error) : resolve(key))));

const COST = { N: 2 ** 14, r: 8, p: 5 };

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt, COST);
  return ["scrypt", COST.N, COST.r, COST.p, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [, N, r, p, salt, key] = stored.split("$");
  const actual = await derive(password, Buffer.from(salt, "base64"), { N: +N, r: +r, p: +p });
  return timingSafeEqual(actual, Buffer.from(key, "base64"));
}

/** Checked when no account has the email, so that both cases take as long. */
export const noAccountHash = hashPassword(randomBytes(16).toString("hex"));
