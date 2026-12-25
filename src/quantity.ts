import { z } from "zod";
import type { Unit } from "./generated/prisma/client.js";

const THOUSANDTHS_PER_UNIT = 1000;
const MAX_QUANTITY = 1_000_000;

/**
 * Parses the quantity of a Movement from the API into the stored form
 * (ADR-0003). Rejects a quantity that is too precise instead of rounding it.
 */
export function quantitySchema(unit: Unit) {
  const precision =
    unit === "piece" ? "a whole number" : "with at most 3 decimal places";
  return z
    .number()
    .refine(
      (quantity) =>
        quantity > 0 &&
        quantity <= MAX_QUANTITY &&
        (unit === "piece"
          ? Number.isInteger(quantity)
          : // Not `quantity * 1000` being whole: 1.005 * 1000 is not.
            toApiQuantity(toThousandths(quantity)) === quantity),
      `must be greater than 0, at most ${MAX_QUANTITY} and ${precision}`,
    )
    .transform(toThousandths);
}

/** Converts a stored quantity (ADR-0003) to a number for the API. */
export function toApiQuantity(thousandths: bigint): number {
  return Number(thousandths) / THOUSANDTHS_PER_UNIT;
}

function toThousandths(quantity: number): bigint {
  return BigInt(Math.round(quantity * THOUSANDTHS_PER_UNIT));
}
