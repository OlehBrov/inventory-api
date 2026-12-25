import type { Express } from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import {
  expectUnauthorized,
  logIn,
  registerWorker,
  TEST_JWT_SECRET,
} from "../test-support/auth.js";
import { createProduct } from "../test-support/products.js";
import { createTestDb, type TestDb } from "../test-support/test-db.js";
import { unknownIds } from "../test-support/unknown-ids.js";

describe("POST /products/:id/issues", () => {
  let testDb: TestDb;
  let app: Express;
  let worker: { id: number; email: string };
  let token: string;
  let productId: number;

  beforeEach(async () => {
    testDb = await createTestDb();
    app = createApp(testDb.db, TEST_JWT_SECRET);
    worker = await registerWorker(app, "worker@example.com");
    token = await logIn(app, worker.email);
    productId = await createProduct(app, token, { sku: "TEA-1", unit: "kg" });
  });

  afterEach(async () => {
    await testDb.cleanup();
  });

  function post(path: string, body: object) {
    return request(app)
      .post(path)
      .set("Authorization", `Bearer ${token}`)
      .send(body);
  }

  function recordIssue(id: number | string, body: object) {
    return post(`/products/${id}/issues`, body);
  }

  async function recordReceipt(id: number, quantity: number) {
    await post(`/products/${id}/receipts`, { quantity }).expect(201);
  }

  async function getStockLevel(id: number): Promise<number> {
    const response = await request(app)
      .get(`/products/${id}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    return response.body.stockLevel;
  }

  /** The Product's Movements, newest first, as `[type, quantity]`. */
  async function getHistory(id: number): Promise<[string, number][]> {
    const response = await request(app)
      .get(`/products/${id}/movements?limit=100`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    return response.body.movements.map(
      ({ type, quantity }: { type: string; quantity: number }) => [
        type,
        quantity,
      ],
    );
  }

  it("records an Issue by the logged-in Worker at the current time", async () => {
    await recordReceipt(productId, 5);
    const before = Date.now();

    const response = await recordIssue(productId, {
      quantity: 1.5,
      comment: "Damaged",
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(Number),
      type: "issue",
      quantity: 1.5,
      comment: "Damaged",
      createdAt: expect.stringMatching(
        /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,
      ),
      worker: { id: worker.id, email: "worker@example.com" },
    });
    const createdAt = Date.parse(response.body.createdAt);
    expect(createdAt).toBeGreaterThanOrEqual(before);
    expect(createdAt).toBeLessThanOrEqual(Date.now());
  });

  it("decreases the stock level of only that Product and joins its history", async () => {
    const otherId = await createProduct(app, token, { sku: "TEA-2" });
    await recordReceipt(productId, 0.3);
    await recordReceipt(otherId, 5);

    await recordIssue(productId, { quantity: 0.1 }).expect(201);

    expect(await getStockLevel(productId)).toBe(0.2);
    expect(await getHistory(productId)).toEqual([
      ["issue", 0.1],
      ["receipt", 0.3],
    ]);
    expect(await getStockLevel(otherId)).toBe(5);
    expect(await getHistory(otherId)).toEqual([["receipt", 5]]);
  });

  it("can issue exactly the whole stock level", async () => {
    await recordReceipt(productId, 1.005);

    await recordIssue(productId, { quantity: 1.005 }).expect(201);

    expect(await getStockLevel(productId)).toBe(0);
  });

  it("rejects an Issue larger than the stock level and changes nothing", async () => {
    await recordReceipt(productId, 1.5);

    const response = await recordIssue(productId, { quantity: 1.501 });

    expect(response.status).toBe(409);
    expect(response.body).toEqual({
      error: {
        code: "INSUFFICIENT_STOCK",
        message: "The Issue exceeds the stock level: 1.5 available",
      },
    });
    expect(await getStockLevel(productId)).toBe(1.5);
    expect(await getHistory(productId)).toEqual([["receipt", 1.5]]);
  });

  it("rejects an Issue of a Product without stock", async () => {
    const response = await recordIssue(productId, { quantity: 0.001 });

    expect(response.status).toBe(409);
    expect(response.body.error).toEqual({
      code: "INSUFFICIENT_STOCK",
      message: "The Issue exceeds the stock level: 0 available",
    });
    expect(await getHistory(productId)).toEqual([]);
  });

  it("lets only as many simultaneous Issues succeed as the stock covers", async () => {
    await recordReceipt(productId, 1);

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        recordIssue(productId, { quantity: 0.3 }),
      ),
    );

    const succeeded = responses.filter(({ status }) => status === 201);
    const rejected = responses.filter(({ status }) => status !== 201);
    expect(succeeded).toHaveLength(3);
    expect(rejected).toHaveLength(7);
    for (const { status, body } of rejected) {
      expect(status).toBe(409);
      expect(body.error).toEqual({
        code: "INSUFFICIENT_STOCK",
        message: "The Issue exceeds the stock level: 0.1 available",
      });
    }
    expect(await getStockLevel(productId)).toBe(0.1);
    expect(await getHistory(productId)).toEqual([
      ["issue", 0.3],
      ["issue", 0.3],
      ["issue", 0.3],
      ["receipt", 1],
    ]);
  });

  it.each([
    ["quantity", "a missing quantity", "kg", {}],
    ["quantity", "a quantity in a string", "kg", { quantity: "1" }],
    ["quantity", "a zero quantity", "kg", { quantity: 0 }],
    ["quantity", "a negative quantity", "kg", { quantity: -1 }],
    [
      "quantity",
      "a quantity over the maximum",
      "kg",
      { quantity: 1000000.001 },
    ],
    ["quantity", "4 decimal places", "kg", { quantity: 1.0001 }],
    ["quantity", "a fraction of a piece", "piece", { quantity: 1.5 }],
    [
      "comment",
      "a 501-character comment",
      "kg",
      { quantity: 1, comment: "a".repeat(501) },
    ],
  ])(
    "responds 400 naming %s for %s, and changes nothing",
    async (field, _case, unit, body) => {
      const id = await createProduct(app, token, { sku: "X-1", unit });
      await recordReceipt(id, 5);

      const response = await recordIssue(id, body);

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: {
          code: "VALIDATION_ERROR",
          message: expect.stringMatching(new RegExp(`^${field}: [^;]+$`)),
        },
      });
      expect(await getStockLevel(id)).toBe(5);
      expect(await getHistory(id)).toEqual([["receipt", 5]]);
    },
  );

  it.each([
    ["trims the comment", "  Damaged \n", "Damaged"],
    ["gives null without a comment", undefined, null],
    ["gives null for a comment of only spaces", "   ", null],
  ])("%s", async (_case, comment, expected) => {
    await recordReceipt(productId, 1);

    const response = await recordIssue(productId, { quantity: 1, comment });

    expect(response.status).toBe(201);
    expect(response.body.comment).toBe(expected);
  });

  it("ignores a Worker, time and type in the request", async () => {
    const other = await registerWorker(app, "other@example.com");
    await recordReceipt(productId, 1);
    const before = Date.now();

    const response = await recordIssue(productId, {
      quantity: 1,
      worker: other,
      workerId: other.id,
      createdAt: "2020-01-01T00:00:00.000Z",
      type: "receipt",
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ type: "issue", worker });
    expect(Date.parse(response.body.createdAt)).toBeGreaterThanOrEqual(before);
    expect(await getStockLevel(productId)).toBe(0);
  });

  it.each(unknownIds)("responds 404 for the id %s", async (id) => {
    const response = await recordIssue(id, { quantity: 1 });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: "Product not found" },
    });
  });

  it("rejects an anonymous request", async () => {
    await recordReceipt(productId, 1);

    const response = await request(app)
      .post(`/products/${productId}/issues`)
      .send({ quantity: 1 });

    expectUnauthorized(response);
    expect(await getStockLevel(productId)).toBe(1);
  });

  it("keeps the stock level if saving the Movement fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await recordReceipt(productId, 1);
    await testDb.db.$executeRawUnsafe(
      `CREATE TRIGGER fail AFTER INSERT ON "Movement" BEGIN SELECT RAISE(ABORT, 'test'); END`,
    );

    const response = await recordIssue(productId, { quantity: 1 });

    expect(response.status).toBe(500);
    expect(await getStockLevel(productId)).toBe(1);
    expect(await getHistory(productId)).toEqual([["receipt", 1]]);
  });
});
