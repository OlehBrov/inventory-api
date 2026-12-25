import express, { Router } from "express";
import type { Db } from "../db.js";
import { ClientError } from "../errors.js";
import { Prisma } from "../generated/prisma/client.js";
import { parseBody } from "../validation.js";
import { loginSchema, registrationSchema } from "./auth.schemas.js";
import { hashPassword, verifyPassword } from "./password.js";
import { limitFailedLogins, limitRegistrations } from "./rate-limits.js";
import { createSession, deleteSession } from "./sessions.js";

/** The auth endpoints that work without a token. */
export function publicAuthRoutes(db: Db, jwtSecret: string): Router {
  const router = Router();

  // Each limiter comes first, so that a limited request costs no parsing or
  // password hashing and one with a malformed body still counts.
  router.post(
    "/auth/register",
    limitRegistrations(),
    express.json(),
    async (req, res) => {
      const { email, password } = parseBody(registrationSchema, req.body);

      const passwordHash = await hashPassword(password);

      try {
        const worker = await db.worker.create({
          data: { email, passwordHash },
          select: { id: true, email: true },
        });
        res.status(201).json(worker);
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          throw new ClientError(
            409,
            "EMAIL_TAKEN",
            "Email is already registered",
          );
        }
        throw error;
      }
    },
  );

  router.post(
    "/auth/login",
    limitFailedLogins(),
    express.json(),
    async (req, res) => {
      const { email, password } = parseBody(loginSchema, req.body);

      const worker = await db.worker.findUnique({ where: { email } });
      const isPasswordCorrect = await verifyPassword(
        password,
        worker?.passwordHash,
      );
      if (!worker || !isPasswordCorrect) {
        throw new ClientError(
          401,
          "INVALID_CREDENTIALS",
          "Email or password is incorrect",
        );
      }

      res.json({ token: await createSession(db, jwtSecret, worker.id) });
    },
  );

  return router;
}

/** The auth endpoints for a logged-in Worker: mount after `authenticate`. */
export function protectedAuthRoutes(db: Db): Router {
  const router = Router();

  router.get("/auth/me", (_req, res) => {
    const { id, email } = res.locals.session.worker;
    res.json({ id, email });
  });

  router.post("/auth/logout", async (_req, res) => {
    await deleteSession(db, res.locals.session.id);
    res.status(204).end();
  });

  return router;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}
