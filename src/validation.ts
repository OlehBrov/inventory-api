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
