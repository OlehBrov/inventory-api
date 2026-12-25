import type { RequestHandler } from "express";
import { type Options, rateLimit } from "express-rate-limit";
import { ClientError } from "../errors.js";

const MINUTE_MS = 60 * 1000;

// Each call makes a limiter with its own counters in process memory.

/** Allows 10 requests an hour from one IP address, whatever their outcome. */
export function limitRegistrations(): RequestHandler {
  return limitByIp({ limit: 10, windowMs: 60 * MINUTE_MS });
}

/**
 * Allows 10 failed logins in 15 minutes from one IP address.
 *
 * Every request counts when it arrives, so that a burst cannot exceed the limit,
 * and stops counting once it gets a response other than `INVALID_CREDENTIALS`.
 * A request that the client aborts gets no response and still counts: otherwise
 * aborting would be a way to have passwords hashed without a limit.
 */
export function limitFailedLogins(): RequestHandler {
  return limitByIp({
    limit: 10,
    windowMs: 15 * MINUTE_MS,
    skipSuccessfulRequests: true,
    // Login responds 401 only with `INVALID_CREDENTIALS`.
    requestWasSuccessful: (_req, res) => res.statusCode !== 401,
  });
}

function limitByIp(options: Partial<Options>): RequestHandler {
  return rateLimit({
    ...options,
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(
        new ClientError(
          429,
          "TOO_MANY_REQUESTS",
          "Too many requests, try again later",
        ),
      );
    },
  });
}
