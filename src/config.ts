import { z } from "zod";

export interface Config {
  port: number;
  databaseUrl: string;
  jwtSecret: string;
}

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z
    .string()
    .regex(/^file:./, "must be a SQLite file URL, e.g. file:./data/dev.db"),
  JWT_SECRET: z.string().min(32, "must have at least 32 characters"),
});

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  const { PORT, DATABASE_URL, JWT_SECRET } = result.data;
  return { port: PORT, databaseUrl: DATABASE_URL, jwtSecret: JWT_SECRET };
}
