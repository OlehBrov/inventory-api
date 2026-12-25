import express, { Router } from "express";
import {
  type Db,
  isRecordNotFoundError,
  isUniqueConstraintError,
} from "../db.js";
import { ClientError } from "../errors.js";
import type { Product } from "../generated/prisma/client.js";
import { toApiQuantity } from "../quantity.js";
import { parseBody, parseId } from "../validation.js";
import { findProduct, productNotFound } from "./find-product.js";
import { newProductSchema, productUpdateSchema } from "./products.schemas.js";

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
        throw skuTaken();
      }
      throw error;
    }
  });

  router.get("/products", async (_req, res) => {
    const products = await db.product.findMany({ orderBy: { sku: "asc" } });
    res.json({ products: products.map(toResponse) });
  });

  router.get("/products/:id", async (req, res) => {
    res.json(toResponse(await findProduct(db, req.params.id)));
  });

  router.patch("/products/:id", express.json(), async (req, res) => {
    const { name, sku } = parseBody(productUpdateSchema, req.body);
    const id = parseId(req.params.id);
    if (!id) {
      throw productNotFound();
    }

    try {
      const product = await db.product.update({
        where: { id },
        data: { name, sku },
      });
      res.json(toResponse(product));
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw skuTaken();
      }
      if (isRecordNotFoundError(error)) {
        throw productNotFound();
      }
      throw error;
    }
  });

  return router;
}

function skuTaken(): ClientError {
  return new ClientError(409, "SKU_TAKEN", "Another Product has this SKU");
}

function toResponse({ id, name, sku, unit, stockLevel }: Product) {
  return { id, name, sku, unit, stockLevel: toApiQuantity(stockLevel) };
}
