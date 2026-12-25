import { z } from "zod";
import type { Unit } from "../generated/prisma/client.js";
import { quantitySchema } from "../quantity.js";
import { countCharacters } from "../validation.js";

const COMMENT_MAX_CHARACTERS = 500;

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
