import { argon2 } from "node:crypto";
import { once } from "node:events";
import { type AddressInfo, connect } from "node:net";
import type { Express } from "express";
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
import { TEST_JWT_SECRET, TEST_PASSWORD } from "../test-support/auth.js";
import { createTestDb, type TestDb } from "../test-support/test-db.js";

// Counts the calls to the real function: a response cannot show whether
// a password was hashed.
vi.mock("node:crypto", async (importOriginal) => {
  const crypto = await importOriginal<typeof import("node:crypto")>();
  return { ...crypto, argon2: vi.fn(crypto.argon2) };
});

const MINUTE_MS = 60 * 1000;

function expectTooManyRequests(response: Response) {
  expect(response.status).toBe(429);
  expect(response.body).toEqual({
    error: {
      code: "TOO_MANY_REQUESTS",
      message: "Too many requests, try again later",
    },
  });
}

describe("rate limits", () => {
  let testDb: TestDb;
  let app: Express;
  let emailCount = 0;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  beforeEach(() => {
    app = createApp(testDb.db, TEST_JWT_SECRET);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  function newEmail(): string {
    emailCount += 1;
    return `worker-${emailCount}@example.com`;
  }

  function post(path: string, body: string | object) {
    return request(app).post(path).type("json").send(body);
  }

  function register(email = newEmail()) {
    return post("/auth/register", { email, password: TEST_PASSWORD });
  }

  /** Uses up the registration limit with requests that hash nothing. */
  async function exhaustRegistrationLimit() {
    for (let i = 0; i < 10; i++) {
      await post("/auth/register", {}).expect(400);
    }
  }

  async function exhaustLoginLimit() {
    const credentials = { email: newEmail(), password: "wrong passphrase" };
    for (let i = 0; i < 10; i++) {
      await post("/auth/login", credentials).expect(401);
    }
    expectTooManyRequests(await post("/auth/login", credentials));
  }

  async function expectOtherEndpointsToWork() {
    await request(app).get("/health").expect(200);
    const response = await request(app).get("/auth/me").expect(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  }

  describe("POST /auth/register", () => {
    it("responds 429 to the 11th request, whatever the outcome of the first 10", async () => {
      const email = newEmail();
      const oversized = { email, password: "a".repeat(101 * 1024) };
      await register(email).expect(201);
      await register(email).expect(409);
      await post("/auth/register", {}).expect(400);
      await post("/auth/register", "{").expect(400);
      await post("/auth/register", oversized).expect(413);
      await register().set("Content-Encoding", "unknown").expect(400);
      for (let i = 0; i < 4; i++) {
        await post("/auth/register", {}).expect(400);
      }

      expectTooManyRequests(await register());
    });

    it("counts server errors", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const brokenDb = await createTestDb();
      app = createApp(brokenDb.db, TEST_JWT_SECRET);
      await brokenDb.db.$executeRaw`DROP TABLE "Worker"`;
      for (let i = 0; i < 10; i++) {
        await register().expect(500);
      }

      expectTooManyRequests(await register());
      await brokenDb.cleanup();
    });

    it("hashes no password for a limited request", async () => {
      await exhaustRegistrationLimit();
      vi.mocked(argon2).mockClear();

      expectTooManyRequests(await register());

      expect(argon2).not.toHaveBeenCalled();
    });

    it("works again an hour after the first request of the window", async () => {
      const start = Date.now();
      vi.useFakeTimers({ toFake: ["Date"], now: start });
      await exhaustRegistrationLimit();

      vi.setSystemTime(start + 60 * MINUTE_MS - 1);
      expectTooManyRequests(await register());
      vi.setSystemTime(start + 60 * MINUTE_MS);
      await register().expect(201);
    });
  });

  describe("POST /auth/login", () => {
    const WRONG_PASSWORD = "wrong passphrase";
    let email: string;

    beforeEach(async () => {
      email = newEmail();
      await register(email).expect(201);
    });

    function login(password: string) {
      return post("/auth/login", { email, password });
    }

    async function failLogins(count: number) {
      for (let i = 0; i < count; i++) {
        const response = await login(WRONG_PASSWORD).expect(401);
        expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
      }
    }

    it("responds 429 after 10 failed logins, even with correct credentials", async () => {
      await failLogins(10);

      expectTooManyRequests(await login(TEST_PASSWORD));
    });

    it("does not count successful logins", async () => {
      await failLogins(9);
      for (let i = 0; i < 11; i++) {
        await login(TEST_PASSWORD).expect(200);
      }

      await failLogins(1);

      expectTooManyRequests(await login(TEST_PASSWORD));
    });

    it("does not count malformed, invalid and oversized requests", async () => {
      await failLogins(9);
      const oversized = "a".repeat(101 * 1024);
      for (let i = 0; i < 4; i++) {
        await post("/auth/login", {}).expect(400);
        await post("/auth/login", "{").expect(400);
        await login(oversized).expect(413);
      }

      await failLogins(1);

      expectTooManyRequests(await login(TEST_PASSWORD));
    });

    it("does not count server errors", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const brokenDb = await createTestDb();
      app = createApp(brokenDb.db, TEST_JWT_SECRET);
      await brokenDb.db.$executeRaw`DROP TABLE "Worker"`;

      for (let i = 0; i < 11; i++) {
        await login(TEST_PASSWORD).expect(500);
      }
      await brokenDb.cleanup();
    });

    it("counts requests that the client aborts, so that aborting does not evade the limit", async () => {
      const server = app.listen(0, "127.0.0.1");
      await once(server, "listening");
      const { port } = server.address() as AddressInfo;
      const body = JSON.stringify({ email, password: WRONG_PASSWORD });
      for (let i = 0; i < 10; i++) {
        const arrived = once(server, "request");
        const socket = connect(port, "127.0.0.1");
        socket.write(
          "POST /auth/login HTTP/1.1\r\nHost: localhost\r\n" +
            "Content-Type: application/json\r\n" +
            `Content-Length: ${body.length}\r\n\r\n${body}`,
        );
        const [, res] = await arrived;
        const closed = once(res, "close");
        socket.destroy();
        await closed;
      }
      server.close();

      expectTooManyRequests(await login(TEST_PASSWORD));
    });

    it("counts concurrent failed logins, so that a burst cannot exceed the limit", async () => {
      const responses = await Promise.all(
        Array.from({ length: 15 }, () => login(WRONG_PASSWORD)),
      );

      const statuses = responses.map(({ status }) => status).sort();
      expect(statuses).toEqual([...Array(10).fill(401), ...Array(5).fill(429)]);
    });

    it("hashes no password for a limited request", async () => {
      await failLogins(10);
      vi.mocked(argon2).mockClear();

      expectTooManyRequests(await login(TEST_PASSWORD));

      expect(argon2).not.toHaveBeenCalled();
    });

    it("works again 15 minutes after the first request of the window", async () => {
      const start = Date.now();
      vi.useFakeTimers({ toFake: ["Date"], now: start });
      app = createApp(testDb.db, TEST_JWT_SECRET);
      await failLogins(10);

      vi.setSystemTime(start + 15 * MINUTE_MS - 1);
      expectTooManyRequests(await login(TEST_PASSWORD));
      vi.setSystemTime(start + 15 * MINUTE_MS);
      await login(TEST_PASSWORD).expect(200);
    });
  });

  it("limits only login when the login limit is used up", async () => {
    await exhaustLoginLimit();

    await register().expect(201);
    await expectOtherEndpointsToWork();
  });

  it("limits only registration when the registration limit is used up", async () => {
    const email = newEmail();
    await register(email).expect(201);
    app = createApp(testDb.db, TEST_JWT_SECRET);
    await exhaustRegistrationLimit();
    expectTooManyRequests(await register());

    await post("/auth/login", { email, password: TEST_PASSWORD }).expect(200);
    await expectOtherEndpointsToWork();
  });

  it("does not limit other endpoints", async () => {
    for (let i = 0; i < 11; i++) {
      await expectOtherEndpointsToWork();
    }
  });

  it("keeps separate counters for each app instance", async () => {
    await exhaustRegistrationLimit();
    await exhaustLoginLimit();

    app = createApp(testDb.db, TEST_JWT_SECRET);

    const email = newEmail();
    await register(email).expect(201);
    await post("/auth/login", { email, password: TEST_PASSWORD }).expect(200);
  });
});
