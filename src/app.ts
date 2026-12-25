import express, { type Express } from "express";
import { protectedAuthRoutes, publicAuthRoutes } from "./auth/auth.routes.js";
import { authenticate } from "./auth/authenticate.js";
import type { Db } from "./db.js";
import { errorHandler, notFoundHandler } from "./errors.js";
import { healthRoutes } from "./health/health.routes.js";
import { movementRoutes } from "./movements/movements.routes.js";
import { productRoutes } from "./products/products.routes.js";

export function createApp(db: Db, jwtSecret: string): Express {
  const app = express();

  // Public: works without a token.
  app.use(healthRoutes(db));
  app.use(publicAuthRoutes(db, jwtSecret));

  // Everything mounted from here on requires a token.
  app.use(authenticate(db, jwtSecret));
  app.use(protectedAuthRoutes(db));
  app.use(productRoutes(db));
  app.use(movementRoutes(db));
  app.use(notFoundHandler);

  app.use(errorHandler);

  return app;
}
