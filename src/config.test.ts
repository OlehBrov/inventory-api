import { describe, expect, it } from "vitest";
import { loadConfig } from "./config.js";

const DATABASE_URL = "file:./data/dev.db";

describe("loadConfig", () => {
  it("reads the port and the database URL", () => {
    expect(loadConfig({ PORT: "8080", DATABASE_URL })).toEqual({
      port: 8080,
      databaseUrl: DATABASE_URL,
    });
  });

  it("uses port 3000 by default", () => {
    expect(loadConfig({ DATABASE_URL }).port).toBe(3000);
  });

  it.each([
    ["PORT", { PORT: "abc", DATABASE_URL }],
    ["PORT", { PORT: "", DATABASE_URL }],
    ["PORT", { PORT: "65536", DATABASE_URL }],
    ["DATABASE_URL", {}],
    ["DATABASE_URL", { DATABASE_URL: "postgres://localhost/shop" }],
  ])("rejects invalid %s: %j", (variable, env) => {
    expect(() => loadConfig(env)).toThrow(variable);
  });
});
