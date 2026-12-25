import { z } from "zod";
import { ClientError } from "./errors.js";

/** Parses a request body or throws a `VALIDATION_ERROR` naming the fields. */
export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  // Express leaves the body undefined when the request has no JSON.
  return parse(schema, body ?? {}, "body");
}

/** Like `parseBody`, for query parameters: they arrive as strings. */
export function parseQuery<T>(schema: z.ZodType<T>, query: unknown): T {
  return parse(schema, query, "query");
}

function parse<T>(schema: z.ZodType<T>, input: unknown, source: string): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const message = result.error.issues
      .map((issue) => `${issue.path.join(".") || source}: ${issue.message}`)
      .join("; ");
    throw new ClientError(400, "VALIDATION_ERROR", message);
  }
  return result.data;
}

const POSITIVE_INTEGER = /^[1-9]\d*$/;

// Prisma's Int is 32-bit: it throws for a larger number.
export const MAX_ID = 2 ** 31 - 1;

/**
 * A positive integer in a query parameter. A longer one than a number can hold
 * exactly is still accepted: the caller limits the value.
 */
export const positiveIntegerParam = z
  .string("must be given once")
  .regex(POSITIVE_INTEGER, "must be a positive integer")
  .transform(Number);

/** Parses an id from a path. Gives `undefined` if no record can have it. */
export function parseId(text: string): number | undefined {
  const id = POSITIVE_INTEGER.test(text) ? Number(text) : undefined;
  return id && id <= MAX_ID ? id : undefined;
}

/** Counts code points, not UTF-16 units: an emoji is one character. */
export function countCharacters(text: string): number {
  return [...text].length;
}
