import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { createTestDb, type TestDb } from "./test-support/test-db.js";

describe("createApp", () => {
  let testDb: TestDb;

  beforeAll(async () => {
    testDb = await createTestDb();
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  it("responds 404 in the common error format for an unknown path", async () => {
    const response = await request(createApp(testDb.db)).get("/unknown");

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: "Resource not found" },
    });
  });

  it("responds 500 without internal details for an unexpected error", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => {});
    const app = createApp(testDb.db);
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
