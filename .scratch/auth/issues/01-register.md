# 01: Register a Worker

**What to build:** A new Worker creates an account with an email and password through `POST /auth/register`, and gets a clear error when the data is invalid or the email is taken. This is the first feature with a table and a request body, so it also brings the first migration, JSON parsing and client error responses that later tickets reuse. See the auth spec (`../spec.md`).

**Blocked by:** None (can start immediately)

**Status:** done

- [x] The first migration creates the Worker table with a unique email, and the test database helper applies migrations.
- [x] A valid request gives `201` with only `id` and `email`; the email is trimmed and lowercased.
- [x] An invalid email, a password outside 12-128 characters, a password equal to the email ignoring case, or a missing field gives `400 VALIDATION_ERROR` naming the field.
- [x] Spaces around the password are preserved.
- [x] A taken email gives `409 EMAIL_TAKEN`, also in another letter case and in concurrent requests.
- [x] Malformed JSON gives `400 INVALID_JSON`, and an oversized body gives `413 PAYLOAD_TOO_LARGE`.
- [x] Unexpected errors still give `500` without internal details.
- [x] The database holds an `argon2id` hash with its salt and parameters, not the password.
- [x] The password and its hash appear in no response or log.
- [x] The package metadata and README require Node.js 24.7.0 or newer.
- [x] The README describes the endpoint, the new error codes, applying migrations during setup, and the open registration limitation.
