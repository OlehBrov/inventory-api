import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { logIn, registerWorker, TEST_JWT_SECRET } from "./test-support/auth.js";
import { createTestDb, type TestDb } from "./test-support/test-db.js";

describe("createApp", () => {
  let testDb: TestDb;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  it("responds 401 to an anonymous request for an unknown path", async () => {
    const response = await request(createApp(testDb.db, TEST_JWT_SECRET)).get(
      "/unknown",
    );

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: "UNAUTHORIZED", message: "Authentication is required" },
    });
  });

  it("responds 404 to an authenticated request for an unknown path", async () => {
    const app = createApp(testDb.db, TEST_JWT_SECRET);
    const worker = await registerWorker(app, "worker@example.com");
    const token = await logIn(app, worker.email);

    const response = await request(app)
      .get("/unknown")
      .set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: "Resource not found" },
    });
  });

  it("responds 500 without internal details for an unexpected error", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const app = createApp(testDb.db, TEST_JWT_SECRET);
    // No route fails unexpectedly by itself, so break the first response.
    vi.spyOn(app.response, "json").mockImplementationOnce(() => {
      throw new Error("secret detail");
    });

    const response = await request(app).get("/health");

    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      error: { code: "INTERNAL_ERROR", message: "Internal server error" },
    });
    expect(consoleError).toHaveBeenCalled();
  });
});
