import type { RequestHandler } from "express";
import type { Db } from "../db.js";
import { ClientError } from "../errors.js";
import { findSession, type Session } from "./sessions.js";

declare global {
  namespace Express {
    interface Locals {
      /** The current session and its Worker. Set for everything mounted after `authenticate`. */
      session: Session;
    }
  }
}

/** Lets through only requests with the token of an active session. */
export function authenticate(db: Db, jwtSecret: string): RequestHandler {
  return async (req, res, next) => {
    const token = /^Bearer +(\S+)$/i.exec(req.get("Authorization") ?? "")?.[1];
    const session = token && (await findSession(db, jwtSecret, token));
    if (!session) {
      // The same for every reason, so that it tells an attacker nothing.
      throw new ClientError(401, "UNAUTHORIZED", "Authentication is required");
    }

    res.locals.session = session;
    next();
  };
}
