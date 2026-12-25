import { z } from "zod";
import type { Unit } from "../generated/prisma/client.js";
import { quantitySchema } from "../quantity.js";
import {
  countCharacters,
  MAX_ID,
  positiveIntegerParam,
} from "../validation.js";

const COMMENT_MAX_CHARACTERS = 500;
const PAGE_DEFAULT_LIMIT = 50;
const PAGE_MAX_LIMIT = 100;

const commentSchema = z
  .string()
  .trim()
  .refine(
    (comment) => countCharacters(comment) <= COMMENT_MAX_CHARACTERS,
    `must have at most ${COMMENT_MAX_CHARACTERS} characters`,
  )
  // An empty comment is stored as absent.
  .transform((comment) => comment || null);

/** The unit decides whether the quantity can have a fraction. */
export function newMovementSchema(unit: Unit) {
  return z.object({
    quantity: quantitySchema(unit),
    comment: commentSchema.optional(),
  });
}

/** The query parameters that choose a page of a Product's history. */
export const historyPageSchema = z.object({
  limit: positiveIntegerParam
    .refine(
      (limit) => limit <= PAGE_MAX_LIMIT,
      `must be at most ${PAGE_MAX_LIMIT}`,
    )
    .default(PAGE_DEFAULT_LIMIT),
  // A number larger than any id is valid, but Prisma would throw for it.
  before: positiveIntegerParam
    .transform((before) => Math.min(before, MAX_ID))
    .optional(),
});
