import type { z } from "zod";
import { ClientError } from "./errors.js";

/** Parses a request body or throws a `VALIDATION_ERROR` naming the fields. */
export function parseBody<T>(schema: z.ZodType<T>, body: unknown): T {
  // Express leaves the body undefined when the request has no JSON.
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    const message = result.error.issues
      .map((issue) => `${issue.path.join(".") || "body"}: ${issue.message}`)
      .join("; ");
    throw new ClientError(400, "VALIDATION_ERROR", message);
  }
  return result.data;
}

// Prisma's Int is 32-bit: it throws for a larger number.
const MAX_ID = 2 ** 31 - 1;

/** Parses an id from a path. Gives `undefined` if no record can have it. */
export function parseId(text: string): number | undefined {
  const id = /^[1-9]\d*$/.test(text) ? Number(text) : undefined;
  return id && id <= MAX_ID ? id : undefined;
}

/** Counts code points, not UTF-16 units: an emoji is one character. */
export function countCharacters(text: string): number {
  return [...text].length;
}
