import type { Db } from "../db.js";
import { ClientError } from "../errors.js";
import type { Product } from "../generated/prisma/client.js";
import { parseId } from "../validation.js";

/** Finds the Product whose id is in a path or throws a `NOT_FOUND`. */
export async function findProduct(db: Db, idText: string): Promise<Product> {
  const id = parseId(idText);
  const product = id && (await db.product.findUnique({ where: { id } }));
  if (!product) {
    throw productNotFound();
  }
  return product;
}

export function productNotFound(): ClientError {
  return new ClientError(404, "NOT_FOUND", "Product not found");
}
