import express, { type Express } from "express";
import type { Db } from "./db.js";
import { errorHandler, notFoundHandler } from "./errors.js";
import { healthRoutes } from "./health/health.routes.js";

export function createApp(db: Db): Express {
  const app = express();

  app.use(healthRoutes(db));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
