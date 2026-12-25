import type { Express } from "express";
import request, { type Response } from "supertest";
import { expect } from "vitest";

export const TEST_JWT_SECRET = "test-secret-of-at-least-32-characters";
export const TEST_PASSWORD = "correct horse battery";

/** Registers a Worker and returns the response body: `id` and `email`. */
export async function registerWorker(
  app: Express,
  email: string,
): Promise<{ id: number; email: string }> {
  const response = await request(app)
    .post("/auth/register")
    .send({ email, password: TEST_PASSWORD })
    .expect(201);
  return response.body;
}

/** Logs in a registered Worker and returns the token. */
export async function logIn(app: Express, email: string): Promise<string> {
  const response = await request(app)
    .post("/auth/login")
    .send({ email, password: TEST_PASSWORD })
    .expect(200);
  return response.body.token;
}

/** Expects the response that protected endpoints give without a valid token. */
export function expectUnauthorized(response: Response) {
  expect(response.status).toBe(401);
  expect(response.body).toEqual({
    error: { code: "UNAUTHORIZED", message: "Authentication is required" },
  });
}
