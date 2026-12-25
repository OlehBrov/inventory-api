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
import { createTestDb, type TestDb } from "../test-support/test-db.js";

/** Rejected both for a new Product and for an update. */
const invalidNamesAndSkus: [field: string, name: string, body: object][] = [
  ["name", "a name of only spaces", { name: "   " }],
  ["name", "a 201-character name", { name: "a".repeat(201) }],
  ["name", "a name that is not a string", { name: 1 }],
  ["sku", "a SKU of only spaces", { sku: "   " }],
  ["sku", "a 51-character SKU", { sku: "A".repeat(51) }],
  ["sku", "a Cyrillic letter in the SKU", { sku: "TEА-1" }],
  ["sku", "an inner space in the SKU", { sku: "TEA 1" }],
  // These become Latin letters when uppercased: "I", "S" and "SS".
  ["sku", "a dotless i in the SKU", { sku: "ı" }],
  ["sku", "a long s in the SKU", { sku: "ſ" }],
  ["sku", "a sharp s in the SKU", { sku: "ß" }],
];

const unknownIds = [
  "999",
  "0",
  "-1",
  "1.5",
  "1e0",
  "0x1",
  "%201",
  "abc",
  // Larger than Prisma's 32-bit Int, and than a safe integer.
  "2147483648",
  "99999999999999999999",
];

describe("Products", () => {
  let testDb: TestDb;
  let app: Express;
  let token: string;

  beforeEach(async () => {
    testDb = await createTestDb();
    app = createApp(testDb.db, TEST_JWT_SECRET);
    const worker = await registerWorker(app, "worker@example.com");
    token = await logIn(app, worker.email);
  });

  afterEach(async () => {
    await testDb.cleanup();
  });

  function createProduct(body: object) {
    return request(app)
      .post("/products")
      .set("Authorization", `Bearer ${token}`)
      .send(body);
  }

  function updateProduct(id: number | string, body: object) {
    return request(app)
      .patch(`/products/${id}`)
      .set("Authorization", `Bearer ${token}`)
      .send(body);
  }

  function get(path: string) {
    return request(app).get(path).set("Authorization", `Bearer ${token}`);
  }

  describe("POST /products", () => {
    it("creates a Product with a stock level of 0", async () => {
      const response = await createProduct({
        name: "Green tea",
        sku: "TEA-1",
        unit: "kg",
      });

      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        id: expect.any(Number),
        name: "Green tea",
        sku: "TEA-1",
        unit: "kg",
        stockLevel: 0,
      });
    });

    it("trims the name and SKU and uppercases the SKU", async () => {
      const response = await createProduct({
        name: "  Зелений чай  ",
        sku: "  az-09_a.b/c ",
        unit: "kg",
      });

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        name: "Зелений чай",
        sku: "AZ-09_A.B/C",
      });
    });

    it.each(["piece", "kg", "l", "m"])("accepts the unit %s", async (unit) => {
      const response = await createProduct({ name: "Tea", sku: "TEA", unit });

      expect(response.status).toBe(201);
      expect(response.body.unit).toBe(unit);
    });

    it.each([
      ["1 character", "a", "A"],
      ["the maximum length", "a".repeat(200), "A".repeat(50)],
      ["200 emoji in the name", "🍵".repeat(200), "TEA"],
    ])("accepts a name and SKU of %s", async (_case, name, sku) => {
      const response = await createProduct({ name, sku, unit: "piece" });

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ name, sku });
    });

    it.each([
      ["name", "a missing name", { name: undefined }],
      ["sku", "a missing SKU", { sku: undefined }],
      ...invalidNamesAndSkus,
      ["unit", "a missing unit", { unit: undefined }],
      ["unit", "an unknown unit", { unit: "box" }],
      ["unit", "a unit in another letter case", { unit: "KG" }],
      ["stockLevel", "a stock level", { stockLevel: 5 }],
      ["stockLevel", "a stock level of null", { stockLevel: null }],
    ])("responds 400 naming %s for %s", async (field, _case, fields) => {
      const response = await createProduct({
        name: "Tea",
        sku: "TEA-1",
        unit: "kg",
        ...fields,
      });

      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        error: {
          code: "VALIDATION_ERROR",
          message: expect.stringMatching(new RegExp(`^${field}: [^;]+$`)),
        },
      });
    });

    it("lets two Products share a name", async () => {
      await createProduct({ name: "Tea", sku: "TEA-1", unit: "kg" });

      const response = await createProduct({
        name: "Tea",
        sku: "TEA-2",
        unit: "kg",
      });

      expect(response.status).toBe(201);
    });

    it("responds 409 when the SKU is taken, also in another letter case", async () => {
      await createProduct({ name: "Tea", sku: "TEA-1", unit: "kg" });

      const response = await createProduct({
        name: "Another tea",
        sku: "tea-1",
        unit: "piece",
      });

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        error: {
          code: "SKU_TAKEN",
          message: "Another Product has this SKU",
        },
      });
    });

    it("creates one Product when the same SKU is sent concurrently", async () => {
      const body = { name: "Tea", sku: "TEA-1", unit: "kg" };

      const responses = await Promise.all(
        [1, 2, 3, 4].map(() => createProduct(body)),
      );

      expect(responses.map(({ status }) => status).sort()).toEqual([
        201, 409, 409, 409,
      ]);
    });
  });

  describe("GET /products", () => {
    it("gives an empty list when there are no Products", async () => {
      const response = await get("/products");

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ products: [] });
    });

    it("gives all Products ordered by SKU, with their stock levels", async () => {
      await createProduct({ name: "Apple", sku: "C-1", unit: "kg" });
      await createProduct({ name: "Cable", sku: "A-1", unit: "m" });
      await createProduct({ name: "Bread", sku: "b-1", unit: "piece" });

      const response = await get("/products");

      expect(response.status).toBe(200);
      const id = expect.any(Number);
      expect(response.body).toEqual({
        products: [
          { id, name: "Cable", sku: "A-1", unit: "m", stockLevel: 0 },
          { id, name: "Bread", sku: "B-1", unit: "piece", stockLevel: 0 },
          { id, name: "Apple", sku: "C-1", unit: "kg", stockLevel: 0 },
        ],
      });
    });
  });

  describe("GET /products/:id", () => {
    it("gives the Product with that id", async () => {
      await createProduct({ name: "Other", sku: "OTHER", unit: "l" });
      const created = await createProduct({
        name: "Tea",
        sku: "TEA-1",
        unit: "kg",
      });

      const response = await get(`/products/${created.body.id}`);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        id: created.body.id,
        name: "Tea",
        sku: "TEA-1",
        unit: "kg",
        stockLevel: 0,
      });
    });

    it.each(unknownIds)("responds 404 for the id %s", async (id) => {
      // Has the id 1, which a lenient parser would find for some of these.
      await createProduct({ name: "Tea", sku: "TEA-1", unit: "kg" });

      const response = await get(`/products/${id}`);

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: { code: "NOT_FOUND", message: "Product not found" },
      });
    });
  });

  describe("PATCH /products/:id", () => {
    const original = { name: "Tea", sku: "TEA-1", unit: "kg", stockLevel: 0 };
    let id: number;

    beforeEach(async () => {
      const { name, sku, unit } = original;
      const response = await createProduct({ name, sku, unit });
      id = response.body.id;
    });

    it.each([
      ["the name", { name: "Green tea" }],
      ["the SKU", { sku: "TEA-2" }],
      ["both", { name: "Green tea", sku: "TEA-2" }],
    ])("changes %s and keeps the rest", async (_case, fields) => {
      const response = await updateProduct(id, fields);

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ id, ...original, ...fields });
      const saved = await get(`/products/${id}`);
      expect(saved.body).toEqual({ id, ...original, ...fields });
    });

    it("trims the name and SKU and uppercases the SKU", async () => {
      const response = await updateProduct(id, {
        name: "  Зелений чай  ",
        sku: "  az-09_a.b/c ",
      });

      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        name: "Зелений чай",
        sku: "AZ-09_A.B/C",
      });
    });

    it.each([
      ...invalidNamesAndSkus,
      ["name", "a name of null", { name: null }],
      ["body", "neither a name nor a SKU", {}],
      ["body", "only an unknown field", { colour: "green" }],
      ["unit", "a unit", { name: "Green tea", unit: "piece" }],
      ["unit", "the current unit", { name: "Green tea", unit: "kg" }],
      ["unit", "only a unit", { unit: "piece" }],
      ["stockLevel", "a stock level", { name: "Green tea", stockLevel: 5 }],
      ["stockLevel", "only a stock level", { stockLevel: 5 }],
    ])(
      "responds 400 naming %s for %s, and changes nothing",
      async (field, _case, fields) => {
        const response = await updateProduct(id, fields);

        expect(response.status).toBe(400);
        expect(response.body).toEqual({
          error: {
            code: "VALIDATION_ERROR",
            message: expect.stringMatching(new RegExp(`^${field}: [^;]+$`)),
          },
        });
        const saved = await get(`/products/${id}`);
        expect(saved.body).toEqual({ id, ...original });
      },
    );

    it("responds 409 for another Product's SKU, and changes nothing", async () => {
      await createProduct({ name: "Coffee", sku: "COF-1", unit: "kg" });

      const response = await updateProduct(id, {
        name: "Green tea",
        sku: "cof-1",
      });

      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        error: { code: "SKU_TAKEN", message: "Another Product has this SKU" },
      });
      const saved = await get(`/products/${id}`);
      expect(saved.body).toEqual({ id, ...original });
    });

    it("accepts the Product's own current SKU", async () => {
      const response = await updateProduct(id, { sku: "tea-1" });

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ id, ...original });
    });

    it.each(unknownIds)("responds 404 for the id %s", async (unknownId) => {
      const response = await updateProduct(unknownId, { name: "Green tea" });

      expect(response.status).toBe(404);
      expect(response.body).toEqual({
        error: { code: "NOT_FOUND", message: "Product not found" },
      });
      const saved = await get(`/products/${id}`);
      expect(saved.body).toEqual({ id, ...original });
    });
  });

  it.each([
    ["post", "/products"],
    ["get", "/products"],
    ["get", "/products/1"],
    ["patch", "/products/1"],
  ] as const)("rejects an anonymous %s %s", async (method, path) => {
    const response = await request(app)[method](path);

    expectUnauthorized(response);
  });

  it("cannot have a negative stock level, even through the database", async () => {
    const { body } = await createProduct({
      name: "Tea",
      sku: "TEA-1",
      unit: "kg",
    });

    const update = testDb.db.product.update({
      where: { id: body.id },
      data: { stockLevel: -1n },
    });

    await expect(update).rejects.toThrow(/CHECK constraint failed/);
    const response = await get(`/products/${body.id}`);
    expect(response.body.stockLevel).toBe(0);
  });
});
