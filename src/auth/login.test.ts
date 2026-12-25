import { argon2, createHash } from "node:crypto";
import { inspect } from "node:util";
import type { Express } from "express";
import { decodeJwt, decodeProtectedHeader } from "jose";
import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { createApp } from "../app.js";
import {
  logIn,
  registerWorker,
  TEST_JWT_SECRET,
  TEST_PASSWORD,
} from "../test-support/auth.js";
import { createTestDb, type TestDb } from "../test-support/test-db.js";

// Counts the calls to the real function: a response cannot show whether
// a password hash was verified.
vi.mock("node:crypto", async (importOriginal) => {
  const crypto = await importOriginal<typeof import("node:crypto")>();
  return { ...crypto, argon2: vi.fn(crypto.argon2) };
});

const HOUR_MS = 60 * 60 * 1000;

describe("POST /auth/login", () => {
  let testDb: TestDb;
  let app: Express;

  beforeAll(async () => {
    testDb = await createTestDb();
    app = createApp(testDb.db, TEST_JWT_SECRET);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  function login(body: object) {
    return request(app).post("/auth/login").send(body);
  }

  it("responds with only a token, whatever the email's letter case and surrounding spaces", async () => {
    await registerWorker(app, "worker@example.com");

    const response = await login({
      email: "  Worker@Example.COM ",
      password: TEST_PASSWORD,
    });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ token: expect.any(String) });
  });

  it("issues an HS256 token with only sub, iat, exp and jti that expires in 12 hours", async () => {
    const worker = await registerWorker(app, "claims@example.com");
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-01-01T08:00Z") });

    const token = await logIn(app, worker.email);

    expect(decodeProtectedHeader(token).alg).toBe("HS256");
    expect(decodeJwt(token)).toEqual({
      sub: String(worker.id),
      iat: Date.parse("2026-01-01T08:00Z") / 1000,
      exp: Date.parse("2026-01-01T20:00Z") / 1000,
      jti: expect.any(String),
    });
  });

  it("gives identical 401 responses for an unknown email and a wrong password, verifying one hash for each", async () => {
    await registerWorker(app, "known@example.com");

    const responses = [];
    for (const email of ["unknown@example.com", "known@example.com"]) {
      vi.mocked(argon2).mockClear();
      const response = await login({ email, password: "wrong passphrase" });
      responses.push(response);
      expect(argon2).toHaveBeenCalledTimes(1);
    }

    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(response.body).toEqual({
        error: {
          code: "INVALID_CREDENTIALS",
          message: "Email or password is incorrect",
        },
      });
    }
  });

  it.each([
    ["email", { password: TEST_PASSWORD }],
    ["password", { email: "a@example.com" }],
  ])("responds 400 naming a missing %s", async (field, body) => {
    const response = await login(body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: expect.stringContaining(`${field}:`),
      },
    });
  });

  it.each([1, 200])(
    "does not apply the length rules to a password of %i characters",
    async (length) => {
      const response = await login({
        email: "a@example.com",
        password: "a".repeat(length),
      });

      expect(response.status).toBe(401);
    },
  );

  it("stores the SHA-256 hash of the token instead of the token", async () => {
    const worker = await registerWorker(app, "stored@example.com");

    const token = await logIn(app, worker.email);

    const sessions = await testDb.db.session.findMany({
      where: { workerId: worker.id },
    });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.tokenHash).toBe(
      createHash("sha256").update(token).digest("hex"),
    );
    expect(inspect(sessions)).not.toContain(token);
  });

  it("deletes expired sessions and keeps active ones", async () => {
    const worker = await registerWorker(app, "cleanup@example.com");
    const other = await registerWorker(app, "cleanup-other@example.com");
    const start = Date.now();
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    await logIn(app, worker.email);
    await logIn(app, other.email);
    vi.setSystemTime(start + 6 * HOUR_MS);
    await logIn(app, worker.email);
    const [active] = await testDb.db.session.findMany({
      where: { workerId: worker.id },
      orderBy: { id: "desc" },
    });

    vi.setSystemTime(start + 13 * HOUR_MS);
    await logIn(app, worker.email);

    const sessions = await testDb.db.session.findMany({
      where: { workerId: { in: [worker.id, other.id] } },
    });
    expect(sessions).toHaveLength(2);
    expect(sessions.map(({ id }) => id)).toContain(active?.id);
  });
});
