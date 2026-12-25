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

describe("POST /products/:id/receipts", () => {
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

  function recordReceipt(id: number | string, body: object) {
    return request(app)
      .post(`/products/${id}/receipts`)
      .set("Authorization", `Bearer ${token}`)
      .send(body);
  }

  async function getStockLevel(id: number): Promise<number> {
    const response = await request(app)
      .get(`/products/${id}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    return response.body.stockLevel;
  }

  it("records a Receipt by the logged-in Worker at the current time", async () => {
    const before = Date.now();

    const response = await recordReceipt(productId, {
      quantity: 1.5,
      comment: "Invoice 42",
    });

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      id: expect.any(Number),
      type: "receipt",
      quantity: 1.5,
      comment: "Invoice 42",
      createdAt: expect.stringMatching(
        /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/,
      ),
      worker: { id: worker.id, email: "worker@example.com" },
    });
    const createdAt = Date.parse(response.body.createdAt);
    expect(createdAt).toBeGreaterThanOrEqual(before);
    expect(createdAt).toBeLessThanOrEqual(Date.now());
  });

  it("increases the stock level of only that Product, also in the list", async () => {
    const otherId = await createProduct(app, token, {
      sku: "TEA-2",
      unit: "kg",
    });

    await recordReceipt(productId, { quantity: 2 }).expect(201);
    await recordReceipt(productId, { quantity: 1.5 }).expect(201);

    expect(await getStockLevel(productId)).toBe(3.5);
    const list = await request(app)
      .get("/products")
      .set("Authorization", `Bearer ${token}`);
    expect(list.body.products).toMatchObject([
      { id: productId, stockLevel: 3.5 },
      { id: otherId, stockLevel: 0 },
    ]);
  });

  it("adds fractions exactly", async () => {
    await recordReceipt(productId, { quantity: 0.1 }).expect(201);
    await recordReceipt(productId, { quantity: 0.2 }).expect(201);

    expect(await getStockLevel(productId)).toBe(0.3);
  });

  it("adds up a stock level larger than 32-bit thousandths", async () => {
    for (let i = 0; i < 5; i++) {
      await recordReceipt(productId, { quantity: 1_000_000 }).expect(201);
    }
    await recordReceipt(productId, { quantity: 0.001 }).expect(201);

    expect(await getStockLevel(productId)).toBe(5_000_000.001);
  });

  it("counts every one of simultaneous Receipts", async () => {
    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        recordReceipt(productId, { quantity: 0.7 }),
      ),
    );

    expect(responses.map(({ status }) => status)).toEqual(Array(10).fill(201));
    expect(await getStockLevel(productId)).toBe(7);
  });

  // Multiplying some of these by 1000 gives a fraction: 1.005 * 1000 is
  // 1004.9999999999999.
  it.each([0.001, 1.005, 4.35, 1.1, 999_999.999, 1_000_000])(
    "accepts the quantity %d and gives it back unchanged",
    async (quantity) => {
      const response = await recordReceipt(productId, { quantity });

      expect(response.status).toBe(201);
      expect(response.body.quantity).toBe(quantity);
      expect(await getStockLevel(productId)).toBe(quantity);
    },
  );

  it("accepts a whole number of pieces", async () => {
    const id = await createProduct(app, token, { sku: "CUP-1", unit: "piece" });

    const response = await recordReceipt(id, { quantity: 3 });

    expect(response.status).toBe(201);
    expect(await getStockLevel(id)).toBe(3);
  });

  it.each([
    ["quantity", "a missing quantity", "kg", {}],
    ["quantity", "a quantity of null", "kg", { quantity: null }],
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
    ["quantity", "4 decimal places near zero", "kg", { quantity: 0.0009 }],
    ["quantity", "a fraction of a piece", "piece", { quantity: 1.5 }],
    ["comment", "a 501-character comment", "kg", { comment: "a".repeat(501) }],
    ["comment", "a comment that is not a string", "kg", { comment: 1 }],
  ])(
    "responds 400 naming %s for %s, and changes nothing",
    async (field, _case, unit, fields) => {
      const id = await createProduct(app, token, { sku: "X-1", unit });
      const valid = field === "comment" ? { quantity: 1 } : {};

      const response = await recordReceipt(id, { ...valid, ...fields });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: {
          code: "VALIDATION_ERROR",
          message: expect.stringMatching(new RegExp(`^${field}: [^;]+$`)),
        },
      });
      expect(await getStockLevel(id)).toBe(0);
      expect(await testDb.db.movement.count()).toBe(0);
    },
  );

  it.each([
    ["trims the comment", "  Invoice 42 \n", "Invoice 42"],
    ["accepts 500 characters", ` ${"🍵".repeat(500)} `, "🍵".repeat(500)],
    ["gives null without a comment", undefined, null],
    ["gives null for an empty comment", "", null],
    ["gives null for a comment of only spaces", "   ", null],
  ])("%s", async (_case, comment, expected) => {
    const response = await recordReceipt(productId, { quantity: 1, comment });

    expect(response.status).toBe(201);
    expect(response.body.comment).toBe(expected);
  });

  it("ignores a Worker, time and type in the request", async () => {
    const other = await registerWorker(app, "other@example.com");
    const before = Date.now();

    const response = await recordReceipt(productId, {
      quantity: 1,
      worker: other,
      workerId: other.id,
      createdAt: "2020-01-01T00:00:00.000Z",
      type: "issue",
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({ type: "receipt", worker });
    expect(Date.parse(response.body.createdAt)).toBeGreaterThanOrEqual(before);
  });

  it.each(unknownIds)("responds 404 for the id %s", async (id) => {
    const response = await recordReceipt(id, { quantity: 1 });

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: "Product not found" },
    });
    expect(await getStockLevel(productId)).toBe(0);
  });

  it("rejects an anonymous request", async () => {
    const response = await request(app)
      .post(`/products/${productId}/receipts`)
      .send({ quantity: 1 });

    expectUnauthorized(response);
    expect(await getStockLevel(productId)).toBe(0);
  });

  // A trigger makes one of the two writes fail, whichever comes first.
  it.each([
    ["the stock level", 'UPDATE ON "Product"'],
    ["the Movement", 'INSERT ON "Movement"'],
  ])("saves nothing if saving %s fails", async (_case, event) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await testDb.db.$executeRawUnsafe(
      `CREATE TRIGGER fail AFTER ${event} BEGIN SELECT RAISE(ABORT, 'test'); END`,
    );

    const response = await recordReceipt(productId, { quantity: 1 });

    expect(response.status).toBe(500);
    expect(await getStockLevel(productId)).toBe(0);
    expect(await testDb.db.movement.count()).toBe(0);
  });

  it.each([0n, -1n])(
    "cannot have a quantity of %d thousandths, even through the database",
    async (quantity) => {
      const create = testDb.db.movement.create({
        data: { productId, workerId: worker.id, type: "receipt", quantity },
      });

      await expect(create).rejects.toThrow(/CHECK constraint failed/);
    },
  );

  it("keeps its Worker and Product from being deleted", async () => {
    await recordReceipt(productId, { quantity: 1 }).expect(201);

    await expect(
      testDb.db.worker.delete({ where: { id: worker.id } }),
    ).rejects.toThrow(/foreign key constraint/i);
    await expect(
      testDb.db.product.delete({ where: { id: productId } }),
    ).rejects.toThrow(/foreign key constraint/i);

    // The refused deletion has not ended the Worker's session either.
    expect(await getStockLevel(productId)).toBe(1);
  });
});
