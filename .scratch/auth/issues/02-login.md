# 02: Log in and protect the API by default

**What to build:** A Worker logs in through `POST /auth/login`, gets a token that works for 12 hours, and sees their own account through `GET /auth/me`. Everything that is not explicitly public requires that token, including endpoints added later and unknown paths. See the auth spec (`../spec.md`) and ADR-0002 (revocable JWT sessions).

**Blocked by:** 01 (Register a Worker)

**Status:** done

- [x] The server does not start when `JWT_SECRET` is missing or shorter than 32 characters; the example environment file and the README include it.
- [x] A migration creates the Session table; deleting a Worker deletes their sessions.
- [x] Correct credentials give `200` with a token; the email is matched regardless of case and surrounding spaces.
- [x] An unknown email and a wrong password give identical `401 INVALID_CREDENTIALS` responses, and both run a hash verification.
- [x] A missing field gives `400 VALIDATION_ERROR`; the password length rules do not apply to login.
- [x] The token contains only `sub`, `iat`, `exp` and `jti`, and expires 12 hours after login.
- [x] The database holds the SHA-256 hash of the token, not the token, and the token does not appear in logs.
- [x] `GET /auth/me` gives `200` with `id` and `email` for a valid token.
- [x] A missing, malformed, forged or expired token, or one whose session is not in the database, gives `401 UNAUTHORIZED` with the same body.
- [x] A route added after the middleware with no authentication code of its own gives `401` to an anonymous request.
- [x] An anonymous request with a malformed body to a protected endpoint gives `401`, not `400`.
- [x] An unknown path gives `401` to an anonymous request and `404` to an authenticated one; the existing test is updated.
- [x] The health check, registration and login work without a token.
- [x] Two logins by one Worker in the same second create two working sessions.
- [x] A successful login deletes expired sessions and keeps active ones.
- [x] The README describes both endpoints, their error codes, how to send the token, and that endpoints are protected by default.
