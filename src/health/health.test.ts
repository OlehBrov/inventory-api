import { join } from "node:path";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { createDb } from "../db.js";
import { TEST_JWT_SECRET } from "../test-support/auth.js";
import { createTestDb, type TestDb } from "../test-support/test-db.js";

describe("GET /health", () => {
  let testDb: TestDb;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  it("responds 200 when the database is available", async () => {
    const response = await request(createApp(testDb.db, TEST_JWT_SECRET)).get(
      "/health",
    );

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });

  it("responds 503 without details when the database is unavailable", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    // SQLite cannot create a file in a directory that does not exist.
    const brokenDb = createDb(
      `file:${join(testDb.dir, "missing-dir", "test.db")}`,
    );

    const response = await request(createApp(brokenDb, TEST_JWT_SECRET)).get(
      "/health",
    );

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: "error" });
    expect(consoleError).toHaveBeenCalled();
  });
});
