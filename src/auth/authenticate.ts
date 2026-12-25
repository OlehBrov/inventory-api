import type { RequestHandler } from "express";
import type { Db } from "../db.js";
import { ClientError } from "../errors.js";
import { findSessionWorker, type SessionWorker } from "./sessions.js";

declare global {
  namespace Express {
    interface Locals {
      /** The logged-in Worker. Set for everything mounted after `authenticate`. */
      worker: SessionWorker;
    }
  }
}

/** Lets through only requests with the token of an active session. */
export function authenticate(db: Db, jwtSecret: string): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer +(\S+)$/i.exec(req.get("Authorization") ?? "")?.[1];
    const worker = token && (await findSessionWorker(db, jwtSecret, token));
    if (!worker) {
      // The same for every reason, so that it tells an attacker nothing.
      throw new ClientError(401, "UNAUTHORIZED", "Authentication is required");
    }

    res.locals.worker = worker;
    next();
  };
}
