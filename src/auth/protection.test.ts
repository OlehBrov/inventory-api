import { createHash, randomUUID } from "node:crypto";
import { inspect } from "node:util";
import express, { type Express } from "express";
import { type JWTPayload, SignJWT, UnsecuredJWT } from "jose";
import request, { type Response } from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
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

const HOUR_MS = 60 * 60 * 1000;

function expectUnauthorized(response: Response) {
  expect(response.status).toBe(401);
  expect(response.body).toEqual({
    error: { code: "UNAUTHORIZED", message: "Authentication is required" },
  });
}

describe("protection by default", () => {
  let testDb: TestDb;
  let app: Express;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  // The rate limit counters belong to the app, so each test gets its own.
  beforeEach(() => {
    app = createApp(testDb.db, TEST_JWT_SECRET);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  function getMe(authorization: string) {
    return request(app).get("/auth/me").set("Authorization", authorization);
  }

  /** Signs a token and stores its session, as only the server could. */
  async function storeToken(
    workerId: number,
    { alg = "HS256", secret = TEST_JWT_SECRET } = {},
  ): Promise<string> {
    const token = await new SignJWT(claims(workerId))
      .setProtectedHeader({ alg })
      .sign(new TextEncoder().encode(secret));
    await storeSession(workerId, token);
    return token;
  }

  function claims(workerId: number): JWTPayload {
    const iat = Math.floor(Date.now() / 1000);
    return {
      sub: String(workerId),
      iat,
      exp: iat + 3600,
      jti: randomUUID(),
    };
  }

  async function storeSession(workerId: number, token: string) {
    await testDb.db.session.create({
      data: {
        tokenHash: createHash("sha256").update(token).digest("hex"),
        workerId,
        expiresAt: new Date(Date.now() + HOUR_MS),
      },
    });
  }

  it("shows a logged-in Worker their own id and email", async () => {
    await registerWorker(app, "someone-else@example.com");
    const worker = await registerWorker(app, "me@example.com");
    const token = await logIn(app, worker.email);

    const response = await getMe(`Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ id: worker.id, email: "me@example.com" });
  });

  it("rejects a request without a token", async () => {
    const response = await request(app).get("/auth/me");

    expectUnauthorized(response);
  });

  it.each(["", "Bearer", "Bearer ", "Bearer not-a-token", "Bearer a.b.c"])(
    "rejects the malformed header %j",
    async (authorization) => {
      const response = await getMe(authorization);

      expectUnauthorized(response);
    },
  );

  it("rejects a valid token sent with another scheme", async () => {
    const worker = await registerWorker(app, "scheme@example.com");
    const token = await logIn(app, worker.email);

    const response = await getMe(`Basic ${token}`);

    expectUnauthorized(response);
  });

  // Each session is stored, so only the signature check can reject the token.
  it.each([
    [
      "signed with another secret",
      { secret: "another-secret-of-32-characters!" },
    ],
    [
      "signed with another algorithm",
      { alg: "HS512", secret: TEST_JWT_SECRET },
    ],
  ])("rejects a token %s", async (name, options) => {
    const worker = await registerWorker(
      app,
      `${name.replaceAll(" ", "-")}@example.com`,
    );
    const genuine = await storeToken(worker.id);
    await getMe(`Bearer ${genuine}`).expect(200);
    const forged = await storeToken(worker.id, options);

    const response = await getMe(`Bearer ${forged}`);

    expectUnauthorized(response);
  });

  it("rejects an unsigned token", async () => {
    const worker = await registerWorker(app, "unsigned@example.com");
    const token = new UnsecuredJWT(claims(worker.id)).encode();
    await storeSession(worker.id, token);

    const response = await getMe(`Bearer ${token}`);

    expectUnauthorized(response);
  });

  it("accepts a token until 12 hours after login and rejects it from then on", async () => {
    const worker = await registerWorker(app, "expiry@example.com");
    const start = Date.parse("2026-01-01T08:00Z");
    vi.useFakeTimers({ toFake: ["Date"], now: start });
    const token = await logIn(app, worker.email);

    vi.setSystemTime(start + 12 * HOUR_MS - 1000);
    await getMe(`Bearer ${token}`).expect(200);
    vi.setSystemTime(start + 12 * HOUR_MS);
    const response = await getMe(`Bearer ${token}`);

    expectUnauthorized(response);
  });

  it("rejects a signed token whose session is not in the database", async () => {
    const worker = await registerWorker(app, "revoked@example.com");
    const token = await logIn(app, worker.email);
    await testDb.db.session.deleteMany({ where: { workerId: worker.id } });

    const response = await getMe(`Bearer ${token}`);

    expectUnauthorized(response);
  });

  it("ends the sessions of a deleted Worker", async () => {
    const worker = await registerWorker(app, "deleted@example.com");
    const token = await logIn(app, worker.email);

    await testDb.db.worker.delete({ where: { id: worker.id } });

    const response = await getMe(`Bearer ${token}`);
    expect(response.status).toBe(401);
    expect(
      await testDb.db.session.count({ where: { workerId: worker.id } }),
    ).toBe(0);
  });

  it("gives two logins in the same second separate working sessions", async () => {
    const worker = await registerWorker(app, "twice@example.com");
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() });

    const tokens = await Promise.all([
      logIn(app, worker.email),
      logIn(app, worker.email),
    ]);

    expect(new Set(tokens).size).toBe(2);
    for (const token of tokens) {
      await getMe(`Bearer ${token}`).expect(200);
    }
  });

  describe("for a route added later with no authentication code", () => {
    let appWithRoute: Express;

    beforeAll(() => {
      appWithRoute = createApp(testDb.db, TEST_JWT_SECRET);
      appWithRoute.post("/added-later", express.json(), (_req, res) => {
        res.json({ added: true });
      });
      // Move the route from the end to its usual place, before the 404 handler.
      const { stack } = appWithRoute.router;
      const [route] = stack.splice(-1);
      const notFoundIndex = stack.findIndex(
        ({ name }) => name === "notFoundHandler",
      );
      if (!route || notFoundIndex === -1) {
        throw new Error("The app has no 404 handler to put the route before");
      }
      stack.splice(notFoundIndex, 0, route);
    });

    it("rejects an anonymous request and accepts an authenticated one", async () => {
      const worker = await registerWorker(app, "added-later@example.com");
      const token = await logIn(app, worker.email);

      const anonymous = await request(appWithRoute).post("/added-later");
      const authenticated = await request(appWithRoute)
        .post("/added-later")
        .set("Authorization", `Bearer ${token}`);

      expectUnauthorized(anonymous);
      expect(authenticated.status).toBe(200);
      expect(authenticated.body).toEqual({ added: true });
    });

    it("rejects an anonymous request before parsing its malformed body", async () => {
      const response = await request(appWithRoute)
        .post("/added-later")
        .type("json")
        .send("{");

      expectUnauthorized(response);
    });
  });

  it("keeps the health check, registration and login public", async () => {
    const credentials = {
      email: "public@example.com",
      password: TEST_PASSWORD,
    };

    await request(app).get("/health").expect(200);
    await request(app).post("/auth/register").send(credentials).expect(201);
    await request(app).post("/auth/login").send(credentials).expect(200);
  });

  it("logs nothing for a login, an accepted token and a rejected one", async () => {
    const worker = await registerWorker(app, "quiet@example.com");
    const methods = ["log", "info", "warn", "error"] as const;
    const spies = methods.map((method) => vi.spyOn(console, method));

    const token = await logIn(app, worker.email);
    await getMe(`Bearer ${token}`).expect(200);
    await getMe(`Bearer ${token}x`).expect(401);

    for (const spy of spies) {
      expect(spy).not.toHaveBeenCalled();
    }
  });

  it("keeps the token and its hash out of the log when the database fails", async () => {
    const brokenDb = await createTestDb();
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const brokenApp = createApp(brokenDb.db, TEST_JWT_SECRET);
    const worker = await registerWorker(brokenApp, "log@example.com");
    const token = await logIn(brokenApp, worker.email);
    await brokenDb.db.$executeRaw`DROP TABLE "Session"`;

    const me = await request(brokenApp)
      .get("/auth/me")
      .set("Authorization", `Bearer ${token}`);
    const login = await request(brokenApp)
      .post("/auth/login")
      .send({ email: worker.email, password: TEST_PASSWORD });
    await brokenDb.cleanup();

    expect([me.status, login.status]).toEqual([500, 500]);
    expect(consoleError).toHaveBeenCalledTimes(2);
    const log = inspect(consoleError.mock.calls, { depth: null });
    // Every token starts with this: the encoded `{"alg":"HS256"`.
    expect(log).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    expect(log).not.toMatch(/[0-9a-f]{64}/);
  });
});
