import { z } from "zod";
import { Unit } from "../generated/prisma/client.js";
import { countCharacters } from "../validation.js";

const NAME_MAX_CHARACTERS = 200;

const nameSchema = z
  .string()
  .trim()
  .refine((name) => {
    const length = countCharacters(name);
    return length >= 1 && length <= NAME_MAX_CHARACTERS;
  }, `must have 1-${NAME_MAX_CHARACTERS} characters`);

const skuSchema = z
  .string()
  .trim()
  // Checked before uppercasing, which turns some other letters into Latin
  // ones, for example "ı" into "I".
  .regex(
    /^[A-Za-z0-9_./-]{1,50}$/,
    "must have 1-50 characters: Latin letters, digits, '-', '_', '.' and '/'",
  )
  .toUpperCase();

export const newProductSchema = z.object({
  name: nameSchema,
  sku: skuSchema,
  unit: z.enum(Unit),
  // Rejected instead of silently ignored: only a Movement changes it.
  stockLevel: z.never("cannot be set").optional(),
});

export const productUpdateSchema = z
  .object({
    name: nameSchema.optional(),
    sku: skuSchema.optional(),
    // Rejected instead of silently ignored.
    unit: z.never("cannot be changed").optional(),
    stockLevel: z.never("cannot be changed").optional(),
  })
  .refine(
    ({ name, sku }) => name !== undefined || sku !== undefined,
    "must contain name or sku",
  );
