import express, { Router } from "express";
import { type Db, isUniqueConstraintError } from "../db.js";
import { ClientError } from "../errors.js";
import type { Product } from "../generated/prisma/client.js";
import { toApiQuantity } from "../quantity.js";
import { parseBody, parseId } from "../validation.js";
import { newProductSchema } from "./products.schemas.js";

/** The Product endpoints: mount after `authenticate`. */
export function productRoutes(db: Db): Router {
  const router = Router();

  router.post("/products", express.json(), async (req, res) => {
    const { name, sku, unit } = parseBody(newProductSchema, req.body);

    try {
      const product = await db.product.create({ data: { name, sku, unit } });
      res.status(201).json(toResponse(product));
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw new ClientError(409, "SKU_TAKEN", "Another Product has this SKU");
      }
      throw error;
    }
  });

  router.get("/products", async (_req, res) => {
    const products = await db.product.findMany({ orderBy: { sku: "asc" } });
    res.json({ products: products.map(toResponse) });
  });

  router.get("/products/:id", async (req, res) => {
    const id = parseId(req.params.id);
    const product = id && (await db.product.findUnique({ where: { id } }));
    if (!product) {
      throw new ClientError(404, "NOT_FOUND", "Product not found");
    }
    res.json(toResponse(product));
  });

  return router;
}

function toResponse({ id, name, sku, unit, stockLevel }: Product) {
  return { id, name, sku, unit, stockLevel: toApiQuantity(stockLevel) };
}
