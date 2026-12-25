import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // Not Prisma's env() helper: it throws when the variable is missing,
  // which would break `prisma generate` on a fresh `npm install`.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
