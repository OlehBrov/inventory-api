import { z } from "zod";

export interface Config {
  port: number;
  databaseUrl: string;
}

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: z
    .string()
    .regex(/^file:./, "must be a SQLite file URL, e.g. file:./data/dev.db"),
});

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const result = envSchema.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid configuration:\n${z.prettifyError(result.error)}`);
  }
  return { port: result.data.PORT, databaseUrl: result.data.DATABASE_URL };
}
