import type { ErrorRequestHandler, RequestHandler, Response } from "express";

/** An error caused by the request. Its message is sent to the client. */
export class ClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Recognizes the errors that Express and its body parser raise for a bad
 * request: they carry a 4xx `status` and, for the body, a `type`.
 */
function toClientError(error: unknown): ClientError | undefined {
  if (error instanceof ClientError) {
    return error;
  }
  if (!(error instanceof Error && "status" in error)) {
    return undefined;
  }
  const { status } = error;
  if (typeof status !== "number" || status < 400 || status > 499) {
    return undefined;
  }
  const type = "type" in error ? error.type : undefined;
  if (type === "entity.parse.failed") {
    return new ClientError(
      400,
      "INVALID_JSON",
      "Request body is not valid JSON",
    );
  }
  if (type === "entity.too.large") {
    return new ClientError(
      413,
      "PAYLOAD_TOO_LARGE",
      "Request body is too large",
    );
  }
  return new ClientError(400, "BAD_REQUEST", "Request cannot be processed");
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
): void {
  res.status(status).json({ error: { code, message } });
}

export const notFoundHandler: RequestHandler = (_req, res) => {
  sendError(res, 404, "NOT_FOUND", "Resource not found");
};

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  const clientError = res.headersSent ? undefined : toClientError(error);
  if (clientError) {
    const { status, code, message } = clientError;
    sendError(res, status, code, message);
    return;
  }
  console.error("Unexpected error", error);
  if (res.headersSent) {
    next(error);
    return;
  }
  sendError(res, 500, "INTERNAL_ERROR", "Internal server error");
};
