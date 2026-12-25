import { globSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createDb, type Db } from "../db.js";

export interface TestDb {
  db: Db;
  dir: string;
  file: string;
  cleanup: () => Promise<void>;
}

/** Opens a migrated SQLite database in its own temporary directory. */
export async function createTestDb(): Promise<TestDb> {
  const dir = await mkdtemp(join(tmpdir(), "inventory-api-"));
  const file = join(dir, "test.db");
  await applyMigrations(file);
  const db = createDb(`file:${file}`);

  return {
    db,
    dir,
    file,
    cleanup: async () => {
      await db.$disconnect();
      await rm(dir, { recursive: true, force: true });
    },
  };
}

/** Runs the SQL files directly: much faster than starting the Prisma CLI. */
async function applyMigrations(file: string): Promise<void> {
  const paths = globSync("prisma/migrations/*/migration.sql").sort();
  const database = new DatabaseSync(file);
  try {
    for (const path of paths) {
      database.exec(await readFile(path, "utf8"));
    }
  } finally {
    database.close();
  }
}
