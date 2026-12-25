import { argon2Sync } from "node:crypto";
import { join } from "node:path";
import { inspect } from "node:util";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { createDb } from "../db.js";
import { TEST_JWT_SECRET, TEST_PASSWORD } from "../test-support/auth.js";
import { createTestDb, type TestDb } from "../test-support/test-db.js";

describe("POST /auth/register", () => {
  let testDb: TestDb;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  function register(body: string | object) {
    return request(createApp(testDb.db, TEST_JWT_SECRET))
      .post("/auth/register")
      .type("json")
      .send(body);
  }

  it("creates a Worker and responds with only the id and normalized email", async () => {
    const response = await register({
      email: "  New.Worker@Example.COM ",
      password: TEST_PASSWORD,
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(Number),
      email: "new.worker@example.com",
    });
  });

  it.each([
    ["email", "an invalid email", { email: "nope", password: TEST_PASSWORD }],
    ["email", "a missing email", { password: TEST_PASSWORD }],
    ["password", "a missing password", { email: "a@example.com" }],
    [
      "password",
      "an 11-character password",
      { email: "a@example.com", password: "a".repeat(11) },
    ],
    [
      "password",
      "a 129-character password",
      { email: "a@example.com", password: "a".repeat(129) },
    ],
    [
      "password",
      "a password of 11 emoji",
      { email: "a@example.com", password: "🔑".repeat(11) },
    ],
    [
      "password",
      "a password equal to the email ignoring case",
      { email: "same@example.com", password: "SAME@Example.com" },
    ],
    [
      "password",
      "a password equal to the email with spaces around it",
      { email: " same@example.com ", password: " same@example.com " },
    ],
  ])("responds 400 naming %s for %s", async (field, _case, body) => {
    const response = await register(body);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: expect.stringContaining(`${field}:`),
      },
    });
  });

  it("names every missing field when there is no body", async () => {
    const response = await request(createApp(testDb.db, TEST_JWT_SECRET)).post(
      "/auth/register",
    );

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(response.body.error.message).toContain("email:");
    expect(response.body.error.message).toContain("password:");
  });

  it.each([12, 128])("accepts a password of %i characters", async (length) => {
    const response = await register({
      email: `length-${length}@example.com`,
      password: "a".repeat(length),
    });

    expect(response.status).toBe(201);
  });

  it("responds 409 when the email is taken, also in another letter case", async () => {
    await register({ email: "taken@example.com", password: TEST_PASSWORD });

    const response = await register({
      email: "Taken@Example.com",
      password: "another passphrase",
    });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: { code: "EMAIL_TAKEN", message: "Email is already registered" },
    });
  });

  it("creates one Worker when the same email is registered concurrently", async () => {
    const body = { email: "race@example.com", password: TEST_PASSWORD };

    const responses = await Promise.all([1, 2, 3, 4].map(() => register(body)));

    expect(responses.map(({ status }) => status).sort()).toEqual([
      201, 409, 409, 409,
    ]);
  });

  it("responds 400 for malformed JSON without logging the body", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});

    const response = await register(`{"password":"${TEST_PASSWORD}"`);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "INVALID_JSON",
        message: "Request body is not valid JSON",
      },
    });
    expect(consoleError).not.toHaveBeenCalled();
  });

  it("responds 413 for an oversized body", async () => {
    const response = await register({
      email: "big@example.com",
      password: "a".repeat(101 * 1024),
    });

    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      error: {
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body is too large",
      },
    });
  });

  it("responds 400 for a body in an unsupported encoding", async () => {
    const response = await register({
      email: "encoding@example.com",
      password: TEST_PASSWORD,
    }).set("Content-Encoding", "unknown");

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: "BAD_REQUEST", message: "Request cannot be processed" },
    });
  });

  it("stores a salted argon2id hash of the exact password, spaces included", async () => {
    const password = "  spaces around me  ";
    await register({ email: "hash@example.com", password });

    const { passwordHash } = await testDb.db.worker.findUniqueOrThrow({
      where: { email: "hash@example.com" },
    });

    const [, algorithm, version, parameters, salt = "", hash] =
      passwordHash.split("$");
    expect([algorithm, version, parameters]).toEqual([
      "argon2id",
      "v=19",
      "m=19456,t=2,p=1",
    ]);
    const expected = argon2Sync("argon2id", {
      message: password,
      nonce: Buffer.from(salt, "base64"),
      memory: 19456,
      passes: 2,
      parallelism: 1,
      tagLength: 32,
    });
    expect(Buffer.from(hash ?? "", "base64")).toEqual(expected);
  });

  it("uses a different salt for each password", async () => {
    const emails = ["salt-1@example.com", "salt-2@example.com"];
    for (const email of emails) {
      await register({ email, password: TEST_PASSWORD });
    }

    const workers = await testDb.db.worker.findMany({
      where: { email: { in: emails } },
    });

    expect(new Set(workers.map((worker) => worker.passwordHash)).size).toBe(2);
  });

  it("keeps the password and its hash out of the response and log when the database fails", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    // The file is created on connect, but it has no tables.
    const emptyDb = createDb(`file:${join(testDb.dir, "empty.db")}`);

    const response = await request(createApp(emptyDb, TEST_JWT_SECRET))
      .post("/auth/register")
      .send({ email: "unlucky@example.com", password: TEST_PASSWORD });
    await emptyDb.$disconnect();

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
    expect(consoleError).toHaveBeenCalled();
    const log = inspect(consoleError.mock.calls, { depth: null });
    expect(log).not.toContain(TEST_PASSWORD);
    expect(log).not.toContain("$argon2id$");
  });
});
