import type { Express } from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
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

describe("GET /products/:id/movements", () => {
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

  /** Records a Receipt and returns the Movement. */
  async function recordReceipt(
    id: number,
    body: { quantity: number; comment?: string },
    workerToken = token,
  ) {
    const response = await request(app)
      .post(`/products/${id}/receipts`)
      .set("Authorization", `Bearer ${workerToken}`)
      .send(body)
      .expect(201);
    return response.body;
  }

  /** Records Receipts with the quantities 1, 2, 3 and so on. */
  async function recordReceipts(count: number) {
    for (let quantity = 1; quantity <= count; quantity++) {
      await recordReceipt(productId, { quantity });
    }
  }

  function getHistory(id: number | string, query = "") {
    return request(app)
      .get(`/products/${id}/movements${query}`)
      .set("Authorization", `Bearer ${token}`);
  }

  /** Reads a page of the Product's history as quantities and `nextBefore`. */
  async function getPage(query = "") {
    const { body } = await getHistory(productId, query).expect(200);
    const quantities: number[] = body.movements.map(
      ({ quantity }: { quantity: number }) => quantity,
    );
    return { quantities, nextBefore: body.nextBefore };
  }

  it("shows the Movements newest first, each with its own Worker", async () => {
    const other = await registerWorker(app, "other@example.com");
    const otherToken = await logIn(app, other.email);
    const first = await recordReceipt(productId, {
      quantity: 1.5,
      comment: "Invoice 42",
    });
    const second = await recordReceipt(productId, { quantity: 2 }, otherToken);

    const response = await getHistory(productId);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      movements: [
        {
          id: second.id,
          type: "receipt",
          quantity: 2,
          comment: null,
          createdAt: second.createdAt,
          worker: { id: other.id, email: "other@example.com" },
        },
        {
          id: first.id,
          type: "receipt",
          quantity: 1.5,
          comment: "Invoice 42",
          createdAt: first.createdAt,
          worker: { id: worker.id, email: "worker@example.com" },
        },
      ],
      nextBefore: null,
    });
  });

  it("shows only the Movements of the requested Product", async () => {
    const otherId = await createProduct(app, token, { sku: "TEA-2" });
    await recordReceipt(productId, { quantity: 1 });
    await recordReceipt(otherId, { quantity: 2 });
    await recordReceipt(productId, { quantity: 3 });

    expect((await getPage()).quantities).toEqual([3, 1]);
  });

  it("gives an empty list for a Product without Movements", async () => {
    const response = await getHistory(productId);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ movements: [], nextBefore: null });
  });

  it("leads through all pages to a last one that is not full", async () => {
    await recordReceipts(5);

    const first = await getPage("?limit=2");
    const second = await getPage(`?limit=2&before=${first.nextBefore}`);
    const third = await getPage(`?limit=2&before=${second.nextBefore}`);

    expect(first.quantities).toEqual([5, 4]);
    expect(second.quantities).toEqual([3, 2]);
    expect(third).toEqual({ quantities: [1], nextBefore: null });
  });

  it("gives a nextBefore of null on a last page that is exactly full", async () => {
    await recordReceipts(4);

    const first = await getPage("?limit=2");
    const second = await getPage(`?limit=2&before=${first.nextBefore}`);

    expect(first.quantities).toEqual([4, 3]);
    expect(second).toEqual({ quantities: [2, 1], nextBefore: null });
  });

  it("neither repeats nor hides a Movement when one is recorded between pages", async () => {
    await recordReceipts(4);

    const first = await getPage("?limit=2");
    await recordReceipt(productId, { quantity: 100 });
    const second = await getPage(`?limit=2&before=${first.nextBefore}`);

    expect(first.quantities).toEqual([4, 3]);
    expect(second).toEqual({ quantities: [2, 1], nextBefore: null });
  });

  it("gives only Movements with an id smaller than before", async () => {
    await recordReceipts(1);
    const { id } = await recordReceipt(productId, { quantity: 2 });

    expect((await getPage(`?before=${id}`)).quantities).toEqual([1]);
    expect((await getPage(`?before=${id + 1}`)).quantities).toEqual([2, 1]);
  });

  it("gives 50 Movements by default and up to 100 on request", async () => {
    await recordReceipts(101);

    expect((await getPage()).quantities).toHaveLength(50);
    expect((await getPage("?limit=1")).quantities).toHaveLength(1);
    expect((await getPage("?limit=100")).quantities).toHaveLength(100);
  });

  // Larger than Prisma's 32-bit Int, and than a safe integer.
  it.each(["2147483648", "99999999999999999999"])(
    "accepts a before of %s, larger than any id",
    async (before) => {
      await recordReceipts(2);

      expect(await getPage(`?before=${before}`)).toEqual({
        quantities: [2, 1],
        nextBefore: null,
      });
    },
  );

  it.each([
    ["limit", "limit=0"],
    ["limit", "limit=101"],
    ["limit", "limit=-1"],
    ["limit", "limit=1.5"],
    ["limit", "limit=1e1"],
    ["limit", "limit=abc"],
    ["limit", "limit="],
    ["limit", "limit=1&limit=2"],
    ["before", "before=0"],
    ["before", "before=-1"],
    ["before", "before=1.5"],
    ["before", "before=abc"],
    ["before", "before="],
    ["before", "before=1&before=2"],
  ])("responds 400 naming %s for ?%s", async (parameter, query) => {
    const response = await getHistory(productId, `?${query}`);

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: expect.stringMatching(new RegExp(`^${parameter}: [^;]+$`)),
      },
    });
  });

  it("names both parameters when both are invalid", async () => {
    const response = await getHistory(productId, "?limit=0&before=0");

    expect(response.status).toBe(400);
    expect(response.body.error.message).toMatch(
      /^limit: [^;]+; before: [^;]+$/,
    );
  });

  it.each(unknownIds)("responds 404 for the id %s", async (id) => {
    const response = await getHistory(id);

    expect(response.status).toBe(404);
    expect(response.body).toEqual({
      error: { code: "NOT_FOUND", message: "Product not found" },
    });
  });

  it("rejects an anonymous request", async () => {
    const response = await request(app).get(`/products/${productId}/movements`);

    expectUnauthorized(response);
  });
});
