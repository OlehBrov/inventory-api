import { argon2, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const argon2Async = promisify(argon2);

const MEMORY_KIB = 19 * 1024;
const PASSES = 2;
const PARALLELISM = 1;
const SALT_BYTES = 16;
const HASH_BYTES = 32;

interface PhcHash {
  memory: number;
  passes: number;
  parallelism: number;
  salt: Buffer;
  hash: Buffer;
}

/** Random bytes in place of a hash, with the current parameters. */
const UNKNOWN_ACCOUNT_HASH = toPhcString(
  randomBytes(SALT_BYTES),
  randomBytes(HASH_BYTES),
);

/**
 * Hashes a password into a PHC string, which keeps the salt and parameters
 * next to the hash so that the parameters can be raised later.
 */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await argon2Async("argon2id", {
    message: password,
    nonce: salt,
    memory: MEMORY_KIB,
    passes: PASSES,
    parallelism: PARALLELISM,
    tagLength: HASH_BYTES,
  });

  return toPhcString(salt, hash);
}

/**
 * Checks a password against a hash made by `hashPassword`. Without a hash it
 * does the same work and returns `false`, so that the response time does not
 * reveal whether the account exists.
 */
export async function verifyPassword(
  password: string,
  passwordHash: string | undefined,
): Promise<boolean> {
  const stored = parsePhcString(passwordHash ?? UNKNOWN_ACCOUNT_HASH);
  const hash = await argon2Async("argon2id", {
    message: password,
    nonce: stored.salt,
    memory: stored.memory,
    passes: stored.passes,
    parallelism: stored.parallelism,
    tagLength: stored.hash.length,
  });

  return timingSafeEqual(hash, stored.hash) && passwordHash !== undefined;
}

function toPhcString(salt: Buffer, hash: Buffer): string {
  const parameters = `m=${MEMORY_KIB},t=${PASSES},p=${PARALLELISM}`;
  return `$argon2id$v=19$${parameters}$${toPhcBase64(salt)}$${toPhcBase64(hash)}`;
}

function parsePhcString(phc: string): PhcHash {
  const match =
    /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([^$]+)\$([^$]+)$/.exec(phc);
  if (!match) {
    // Without the value: a hash must not get into logs.
    throw new Error("Stored password hash has an unexpected format");
  }
  const [, memory, passes, parallelism, salt = "", hash = ""] = match;
  return {
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    salt: Buffer.from(salt, "base64"),
    hash: Buffer.from(hash, "base64"),
  };
}

function toPhcBase64(bytes: Buffer): string {
  return bytes.toString("base64").replace(/=+$/, "");
}
