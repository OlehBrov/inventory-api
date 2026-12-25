import type { Express } from "express";
import request, { type Response } from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../app.js";
import {
  logIn,
  registerWorker,
  TEST_JWT_SECRET,
} from "../test-support/auth.js";
import { createTestDb, type TestDb } from "../test-support/test-db.js";

function expectUnauthorized(response: Response) {
  expect(response.status).toBe(401);
  expect(response.body).toEqual({
    error: { code: "UNAUTHORIZED", message: "Authentication is required" },
  });
}

describe("POST /auth/logout", () => {
  let testDb: TestDb;
  let app: Express;

  beforeAll(async () => {
    testDb = await createTestDb();
    app = createApp(testDb.db, TEST_JWT_SECRET);
  });

  afterAll(async () => {
    await testDb.cleanup();
  });

  function logOut(token: string) {
    return request(app)
      .post("/auth/logout")
      .set("Authorization", `Bearer ${token}`);
  }

  function getMe(token: string) {
    return request(app).get("/auth/me").set("Authorization", `Bearer ${token}`);
  }

  it("responds 204 with an empty body and deletes the session", async () => {
    const worker = await registerWorker(app, "worker@example.com");
    const token = await logIn(app, worker.email);

    const response = await logOut(token);

    expect(response.status).toBe(204);
    expect(response.text).toBe("");
    expect(
      await testDb.db.session.count({ where: { workerId: worker.id } }),
    ).toBe(0);
  });

  it("makes the token stop working at once, also for another logout", async () => {
    const worker = await registerWorker(app, "revoked@example.com");
    const token = await logIn(app, worker.email);
    await getMe(token).expect(200);

    await logOut(token).expect(204);

    expectUnauthorized(await getMe(token));
    expectUnauthorized(await logOut(token));
  });

  it("keeps the Worker's other sessions and other Workers' sessions", async () => {
    const worker = await registerWorker(app, "devices@example.com");
    const other = await registerWorker(app, "other@example.com");
    const phone = await logIn(app, worker.email);
    const computer = await logIn(app, worker.email);
    const otherToken = await logIn(app, other.email);

    await logOut(phone).expect(204);

    await getMe(computer).expect(200);
    await getMe(otherToken).expect(200);
  });

  it("rejects a request without a token", async () => {
    const response = await request(app).post("/auth/logout");

    expectUnauthorized(response);
  });

  it("rejects an invalid token", async () => {
    const response = await logOut("not-a-token");

    expectUnauthorized(response);
  });
});
