import { Router } from "express";
import type { Db } from "../db.js";

export function healthRoutes(db: Db): Router {
  const router = Router();

  router.get("/health", async (_req, res) => {
    try {
      await db.$queryRaw`SELECT 1`;
    } catch (error) {
      console.error("Health check failed: database is unavailable", error);
      res.status(503).json({ status: "error" });
      return;
    }
    res.json({ status: "ok" });
  });

  return router;
}
