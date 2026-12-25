# 02: Log in and protect the API by default

**What to build:** A Worker logs in through `POST /auth/login`, gets a token that works for 12 hours, and sees their own account through `GET /auth/me`. Everything that is not explicitly public requires that token, including endpoints added later and unknown paths. See the auth spec (`../spec.md`) and ADR-0002 (revocable JWT sessions).

**Blocked by:** 01 (Register a Worker)

**Status:** ready-for-agent

- [ ] The server does not start when `JWT_SECRET` is missing or shorter than 32 characters; the example environment file and the README include it.
- [ ] A migration creates the Session table; deleting a Worker deletes their sessions.
- [ ] Correct credentials give `200` with a token; the email is matched regardless of case and surrounding spaces.
- [ ] An unknown email and a wrong password give identical `401 INVALID_CREDENTIALS` responses, and both run a hash verification.
- [ ] A missing field gives `400 VALIDATION_ERROR`; the password length rules do not apply to login.
- [ ] The token contains only `sub`, `iat`, `exp` and `jti`, and expires 12 hours after login.
- [ ] The database holds the SHA-256 hash of the token, not the token, and the token does not appear in logs.
- [ ] `GET /auth/me` gives `200` with `id` and `email` for a valid token.
- [ ] A missing, malformed, forged or expired token, or one whose session is not in the database, gives `401 UNAUTHORIZED` with the same body.
- [ ] A route added after the middleware with no authentication code of its own gives `401` to an anonymous request.
- [ ] An anonymous request with a malformed body to a protected endpoint gives `401`, not `400`.
- [ ] An unknown path gives `401` to an anonymous request and `404` to an authenticated one; the existing test is updated.
- [ ] The health check, registration and login work without a token.
- [ ] Two logins by one Worker in the same second create two working sessions.
- [ ] A successful login deletes expired sessions and keeps active ones.
- [ ] The README describes both endpoints, their error codes, how to send the token, and that endpoints are protected by default.
