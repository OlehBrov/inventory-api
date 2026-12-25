import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createDb, type Db } from "../db.js";

export interface TestDb {
  db: Db;
  dir: string;
  cleanup: () => Promise<void>;
}

/** Opens a SQLite database in its own temporary directory. */
export async function createTestDb(): Promise<TestDb> {
  const dir = await mkdtemp(join(tmpdir(), "inventory-api-"));
  const db = createDb(`file:${join(dir, "test.db")}`);

  return {
    db,
    dir,
    cleanup: async () => {
      await db.$disconnect();
      await rm(dir, { recursive: true, force: true });
    },
  };
}
