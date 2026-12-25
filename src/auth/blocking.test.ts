import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import request from "supertest";
import { expect, it } from "vitest";
import { createApp } from "../app.js";
import {
  expectUnauthorized,
  logIn,
  registerWorker,
  TEST_JWT_SECRET,
  TEST_PASSWORD,
} from "../test-support/auth.js";
import { createProduct } from "../test-support/products.js";
import { createTestDb } from "../test-support/test-db.js";

/** The SQL that the README gives for blocking worker@example.com. */
async function readBlockingSql(): Promise<string> {
  const readme = await readFile("README.md", "utf8");
  const sql = /```sql\r?\n(.*?)```/s.exec(readme)?.[1];
  if (!sql) {
    throw new Error("The README has no SQL for blocking a Worker");
  }
  return sql;
}

it("blocks only the given Worker, who has Movements, with the SQL from the README", async () => {
  const sql = await readBlockingSql();
  const { db, file, cleanup } = await createTestDb();
  try {
    const app = createApp(db, TEST_JWT_SECRET);
    const worker = await registerWorker(app, "worker@example.com");
    const other = await registerWorker(app, "other@example.com");
    const token = await logIn(app, worker.email);
    const otherToken = await logIn(app, other.email);
    const productId = await createProduct(app, token);
    await request(app)
      .post(`/products/${productId}/receipts`)
      .set("Authorization", `Bearer ${token}`)
      .send({ quantity: 1 })
      .expect(201);

    const database = new DatabaseSync(file);
    database.exec(sql);
    database.close();

    const me = await request(app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${token}`);
    expectUnauthorized(me);
    const login = await request(app)
      .post("/auth/login")
      .send({ email: worker.email, password: TEST_PASSWORD });
    expect(login.status).toBe(401);
    expect(login.body.error.code).toBe("INVALID_CREDENTIALS");
    await request(app)
      .get("/auth/me")
      .set("Authorization", `Bearer ${otherToken}`)
      .expect(200);
    await logIn(app, other.email);
  } finally {
    await cleanup();
  }
});
