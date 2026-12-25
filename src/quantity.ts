const THOUSANDTHS_PER_UNIT = 1000;

/** Converts a stored quantity (ADR-0003) to a number for the API. */
export function toApiQuantity(thousandths: bigint): number {
  return Number(thousandths) / THOUSANDTHS_PER_UNIT;
}
