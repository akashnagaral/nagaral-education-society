import { randomBytes, scryptSync, timingSafeEqual } from "crypto";

const KEY_LEN = 32;
const COST = 16384;

/** Format: scrypt$<salt base64>$<hash base64> */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, KEY_LEN, { N: COST });
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltB64, hashB64] = stored.split("$");
  if (scheme !== "scrypt" || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, "base64");
  const actual = scryptSync(password, Buffer.from(saltB64, "base64"), expected.length, {
    N: COST,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
