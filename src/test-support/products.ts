import type { Express } from "express";
import request from "supertest";

/** Creates a Product as a logged-in Worker and returns its id. */
export async function createProduct(
  app: Express,
  token: string,
  { sku = "TEA-1", unit = "kg" } = {},
): Promise<number> {
  const response = await request(app)
    .post("/products")
    .set("Authorization", `Bearer ${token}`)
    .send({ name: "Tea", sku, unit })
    .expect(201);
  return response.body.id;
}
