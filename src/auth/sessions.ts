import { createHash, randomUUID } from "node:crypto";
import { errors, jwtVerify, SignJWT } from "jose";
import type { Db } from "../db.js";

const ALGORITHM = "HS256";
const SESSION_LIFETIME_SECONDS = 12 * 60 * 60;

export interface SessionWorker {
  id: number;
  email: string;
}

/** Starts a session for a Worker, deletes expired ones, returns the token. */
export async function createSession(
  db: Db,
  jwtSecret: string,
  workerId: number,
): Promise<string> {
  const now = new Date();
  const issuedAt = Math.floor(now.getTime() / 1000);
  const expiresAt = issuedAt + SESSION_LIFETIME_SECONDS;

  const token = await new SignJWT()
    .setProtectedHeader({ alg: ALGORITHM })
    .setSubject(String(workerId))
    .setIssuedAt(issuedAt)
    .setExpirationTime(expiresAt)
    // Keeps two logins in the same second distinct.
    .setJti(randomUUID())
    .sign(toKey(jwtSecret));

  await db.$transaction([
    db.session.deleteMany({ where: { expiresAt: { lte: now } } }),
    db.session.create({
      data: {
        tokenHash: hashToken(token),
        workerId,
        expiresAt: new Date(expiresAt * 1000),
      },
    }),
  ]);

  return token;
}

/** Finds the Worker whose active session the token belongs to, if any. */
export async function findSessionWorker(
  db: Db,
  jwtSecret: string,
  token: string,
): Promise<SessionWorker | undefined> {
  if (!(await isGenuineAndUnexpired(token, jwtSecret))) {
    return undefined;
  }
  // Logout deletes the session, so a valid signature is not enough (ADR-0002).
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: { worker: { select: { id: true, email: true } } },
  });
  return session?.worker;
}

async function isGenuineAndUnexpired(
  token: string,
  jwtSecret: string,
): Promise<boolean> {
  try {
    await jwtVerify(token, toKey(jwtSecret), { algorithms: [ALGORITHM] });
    return true;
  } catch (error) {
    if (error instanceof errors.JOSEError) {
      return false;
    }
    throw error;
  }
}

function toKey(jwtSecret: string): Uint8Array {
  return new TextEncoder().encode(jwtSecret);
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
