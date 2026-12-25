import express, { Router } from "express";
import type { Db } from "../db.js";
import { ClientError } from "../errors.js";
import { Prisma } from "../generated/prisma/client.js";
import { parseBody } from "../validation.js";
import { registrationSchema } from "./auth.schemas.js";
import { hashPassword } from "./password.js";

export function authRoutes(db: Db): Router {
  const router = Router();

  router.post("/auth/register", express.json(), async (req, res) => {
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
  });

  return router;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}
