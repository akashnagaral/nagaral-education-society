/**
 * Make a password hash for src/lib/portal-users.ts
 *
 *   node scripts/hash-password.mjs "my password"   -> prints the hash
 *   node scripts/hash-password.mjs --random        -> prints a new random password and its hash
 *
 * Only the hash goes into the code. Never commit the password itself.
 */
import { randomBytes, scryptSync } from "crypto";

const KEY_LEN = 32;
const COST = 16384;

function hash(password) {
  const salt = randomBytes(16);
  const out = scryptSync(password, salt, KEY_LEN, { N: COST });
  return `scrypt$${salt.toString("base64")}$${out.toString("base64")}`;
}

const arg = process.argv[2];
if (!arg) {
  console.error('Usage: node scripts/hash-password.mjs "password"  |  --random');
  process.exit(1);
}

if (arg === "--random") {
  const password = randomBytes(12).toString("base64url");
  console.log(`password: ${password}`);
  console.log(`hash:     ${hash(password)}`);
} else {
  console.log(hash(arg));
}
