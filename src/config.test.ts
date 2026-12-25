import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

const DATABASE_URL = "file:./data/dev.db";
const JWT_SECRET = "a".repeat(32);

describe("loadConfig", () => {
  it("reads the port, the database URL and the signing secret", () => {
    expect(loadConfig({ PORT: "8080", DATABASE_URL, JWT_SECRET })).toEqual({
      port: 8080,
      databaseUrl: DATABASE_URL,
      jwtSecret: JWT_SECRET,
    });
  });

  it("uses port 3000 by default", () => {
    expect(loadConfig({ DATABASE_URL, JWT_SECRET }).port).toBe(3000);
  });

  it.each([
    ["PORT", { PORT: "abc", DATABASE_URL, JWT_SECRET }],
    ["PORT", { PORT: "", DATABASE_URL, JWT_SECRET }],
    ["PORT", { PORT: "65536", DATABASE_URL, JWT_SECRET }],
    ["DATABASE_URL", { JWT_SECRET }],
    ["DATABASE_URL", { DATABASE_URL: "postgres://localhost/shop", JWT_SECRET }],
    ["JWT_SECRET", { DATABASE_URL }],
    ["JWT_SECRET", { DATABASE_URL, JWT_SECRET: "a".repeat(31) }],
  ])("rejects invalid %s: %j", (variable, env) => {
    expect(() => loadConfig(env)).toThrow(variable);
  });
});
