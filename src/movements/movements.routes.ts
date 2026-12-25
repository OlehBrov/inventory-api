import express, { Router } from "express";
import { type Db, isRecordNotFoundError } from "../db.js";
import { ClientError } from "../errors.js";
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
      createMovement(db, {
        productId: product.id,
        workerId: res.locals.session.worker.id,
        type: "receipt",
        quantity,
        comment,
      }),
      db.product.update({
        where: { id: product.id },
        data: { stockLevel: { increment: quantity } },
      }),
    ]);

    res.status(201).json(toResponse(movement));
  });

  router.post("/products/:id/issues", express.json(), async (req, res) => {
    const product = await findProduct(db, req.params.id);
    const { quantity, comment } = parseBody(
      newMovementSchema(product.unit),
      req.body,
    );

    try {
      // The first update checks the stock level and subtracts in one statement
      // (ADR-0003). It fails if the stock level is too low, which rolls back
      // the transaction. Keep it a batch: other requests share the connection,
      // and their queries can get into an interactive transaction.
      const [, movement] = await db.$transaction([
        db.product.update({
          where: { id: product.id, stockLevel: { gte: quantity } },
          data: { stockLevel: { decrement: quantity } },
        }),
        createMovement(db, {
          productId: product.id,
          workerId: res.locals.session.worker.id,
          type: "issue",
          quantity,
          comment,
        }),
      ]);
      res.status(201).json(toResponse(movement));
    } catch (error) {
      if (isRecordNotFoundError(error)) {
        // Read again: another Movement may have changed it since `findProduct`.
        const { stockLevel } = await findProduct(db, req.params.id);
        throw insufficientStock(stockLevel);
      }
      throw error;
    }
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

/** Not awaited, so that it can be part of a batch transaction. */
function createMovement(db: Db, data: Prisma.MovementUncheckedCreateInput) {
  return db.movement.create({ data, include: withWorker });
}

function insufficientStock(stockLevel: bigint): ClientError {
  return new ClientError(
    409,
    "INSUFFICIENT_STOCK",
    `The Issue exceeds the stock level: ${toApiQuantity(stockLevel)} available`,
  );
}
