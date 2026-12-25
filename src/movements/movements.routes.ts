import express, { Router } from "express";
import type { Db } from "../db.js";
import type { Prisma } from "../generated/prisma/client.js";
import { findProduct } from "../products/find-product.js";
import { toApiQuantity } from "../quantity.js";
import { parseBody, parseQuery } from "../validation.js";
import { historyPageSchema, newMovementSchema } from "./movements.schemas.js";

const withWorker = {
  worker: { select: { id: true, email: true } },
} satisfies Prisma.MovementInclude;

type MovementWithWorker = Prisma.MovementGetPayload<{
  include: typeof withWorker;
}>;

/**
 * The Movement endpoints: mount after `authenticate`. Nothing else may change
 * a stock level (ADR-0003).
 */
export function movementRoutes(db: Db): Router {
  const router = Router();

  router.post("/products/:id/receipts", express.json(), async (req, res) => {
    const product = await findProduct(db, req.params.id);
    const { quantity, comment } = parseBody(
      newMovementSchema(product.unit),
      req.body,
    );

    const [movement] = await db.$transaction([
      db.movement.create({
        data: {
          productId: product.id,
          workerId: res.locals.session.worker.id,
          type: "receipt",
          quantity,
          comment,
        },
        include: withWorker,
      }),
      db.product.update({
        where: { id: product.id },
        data: { stockLevel: { increment: quantity } },
      }),
    ]);

    res.status(201).json(toResponse(movement));
  });

  router.get("/products/:id/movements", async (req, res) => {
    const product = await findProduct(db, req.params.id);

    const { limit, before } = parseQuery(historyPageSchema, req.query);

    // One more than the page holds shows whether there is a next page.
    const found = await db.movement.findMany({
      where: { productId: product.id, id: { lt: before } },
      orderBy: { id: "desc" },
      take: limit + 1,
      include: withWorker,
    });

    const movements = found.slice(0, limit);
    const nextBefore =
      found.length > limit ? (movements.at(-1)?.id ?? null) : null;
    res.json({ movements: movements.map(toResponse), nextBefore });
  });

  return router;
}

function toResponse(movement: MovementWithWorker) {
  const { id, type, quantity, comment, createdAt, worker } = movement;
  return {
    id,
    type,
    quantity: toApiQuantity(quantity),
    comment,
    createdAt,
    worker,
  };
}
