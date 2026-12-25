# Worker authentication

Status: ready-for-agent

Uses the vocabulary of `GLOSSARY.md`. The session design is recorded in ADR-0002 (revocable JWT sessions).

## Problem Statement

The Inventory API does not know who is calling it. Endpoints that will expose and change the shop's stock must be available only to Workers, but today anything added to the API is open to everyone. Protecting endpoints one by one is not enough: sooner or later someone forgets, and an endpoint becomes public unnoticed.

## Solution

A Worker registers with an email and password, logs in to get a token, and sends that token with every request. A session lasts 12 hours, enough for a shift, and logging out ends it at once. Only the health check, registration and login work without authentication. Everything else, including endpoints added later, is protected unless it is explicitly made public.

## User Stories

### Registration

1. As a new Worker, I want to register with my email and a password, so that I have my own account.
2. As a new Worker, I want spaces around my email and its letter case to be ignored, so that a typing accident does not create a different account.
3. As a new Worker, I want a clear error that names the invalid field, so that I can correct my request.
4. As a new Worker, I want to use any characters in my password, including spaces, so that I can use a passphrase or a password manager.
5. As a new Worker, I want a password that is too short or equal to my email to be rejected, so that my account is not easy to guess.
6. As a new Worker, I want to be told that an email is already registered, so that I know to log in instead.
7. As a Worker, I want my email to belong to only one account, even if two registrations arrive at the same moment, so that my account is unambiguous.
8. As a Worker, I want my password never to be stored or returned in readable form, so that a leaked database does not reveal it.

### Login and sessions

9. As a Worker, I want to log in with my email and password and get a token, so that I can use the API.
10. As a Worker, I want to log in regardless of the letter case of my email, so that my device's autocapitalization does not lock me out.
11. As a Worker, I want my session to last 12 hours, so that I log in once per shift.
12. As a Worker, I want an expired session to stop working, so that a forgotten device does not keep access forever.
13. As a Worker, I want to be logged in on several devices at once, so that I can use both a phone and a computer.
14. As a Worker, I want to see which account I am logged in to, so that I can check that my session is alive.
15. As a Worker, I want the login error not to reveal whether my email is registered, so that strangers cannot use login to find accounts.

### Logout

16. As a Worker, I want to log out and have my token stop working at once, so that nobody can use it after me.
17. As a Worker, I want logging out on one device to leave my other devices logged in, so that my work there is not interrupted.
18. As a Worker, I want other Workers' sessions to be unaffected by my logout, so that we do not disturb each other.

### Protection

19. As a shop owner, I want everything except the health check, registration and login to require authentication, so that strangers cannot see or change the stock.
20. As a developer, I want a new endpoint to be protected without any extra code, so that I cannot forget to protect it.
21. As a developer, I want making an endpoint public to be a deliberate step, so that it is visible in review.
22. As a shop owner, I want anonymous requests to unknown paths to look the same as requests to protected ones, so that strangers cannot discover which endpoints exist.
23. As a Worker, I want an unknown path to give a "not found" error when I am logged in, so that I can tell a typo from an access problem.
24. As a shop owner, I want forged, altered, expired and revoked tokens to be rejected alike, so that an attacker learns nothing from the response.
25. As a shop owner, I want repeated failed logins to be limited, so that passwords cannot be guessed by brute force.
26. As a shop owner, I want registrations to be limited, so that a script cannot flood the database or overload the server.
27. As a Worker, I want successful logins not to count towards the limit, so that normal use never locks me out.

### Clients and operations

28. As a client developer, I want every error in the common format with a stable code, so that I can handle errors without parsing messages.
29. As a client developer, I want malformed or oversized requests to give a client error, not a server error, so that I know the problem is on my side.
30. As a client developer, I want to send the token in a standard header, so that any kind of client can use the API.
31. As an operator, I want the server to refuse to start without a strong signing secret, so that I cannot run it insecurely by mistake.
32. As an operator, I want changing the signing secret to end all sessions, so that I can react to a leak.
33. As an operator, I want expired sessions to be removed without a separate job, so that the database does not grow forever.
34. As an operator, I want the health check to stay public, so that monitoring needs no credentials.
35. As an operator, I want passwords, hashes and tokens never to appear in logs, so that logs are safe to share.
36. As an operator, I want the known limitations documented, so that I do not expose the API to the internet unprepared.

## Implementation Decisions

### API contract

| Endpoint | Access | Request body | Success |
| --- | --- | --- | --- |
| `GET /health` | public | - | unchanged |
| `POST /auth/register` | public | `email`, `password` | `201` with `id`, `email`; no token |
| `POST /auth/login` | public | `email`, `password` | `200` with `token` |
| `POST /auth/logout` | protected | - | `204`, empty body |
| `GET /auth/me` | protected | - | `200` with `id`, `email` |

Errors keep the existing format, an `error` object with `code` and `message`:

| Status | Code | When |
| --- | --- | --- |
| `400` | `INVALID_JSON` | The body is not valid JSON |
| `400` | `VALIDATION_ERROR` | Invalid fields; `message` names them |
| `401` | `INVALID_CREDENTIALS` | Wrong email or password |
| `401` | `UNAUTHORIZED` | The token is missing, invalid, expired or revoked; the reason is not disclosed |
| `409` | `EMAIL_TAKEN` | The email is already registered |
| `413` | `PAYLOAD_TOO_LARGE` | The body exceeds the Express default limit |
| `429` | `TOO_MANY_REQUESTS` | A rate limit is exceeded |

### Modules

- **Auth** (new): registration, login, logout, the current Worker, password hashing, sessions and the authentication middleware.
- **App**: mounts the public routes, then the authentication middleware, then everything else, including the 404 handler. The app factory also receives the signing secret.
- **Errors**: the error handler learns to answer with client errors instead of always giving `500`.
- **Config**: reads the new `JWT_SECRET`, which is required, has at least 32 characters and has no default.

### Protection

- One middleware protects everything mounted after it. An endpoint is public only if it is mounted before it.
- An anonymous request to an unknown path therefore gets `401`, not `404`.
- The body of a protected request is parsed only after authentication.

### Schema

- **Worker**: id, unique email, password hash, creation time.
- **Session**: unique token hash, Worker, expiry time, creation time. Deleting a Worker deletes their sessions.
- These are the project's first tables, so they come with its first migrations.

### Registration and passwords

- Registration is open to anyone who can reach the API.
- The email is trimmed, lowercased, checked for format and not verified by a message.
- The password has 12-128 characters, is never trimmed and must not equal the email, ignoring case. There are no composition rules.
- Email uniqueness relies on the database constraint, not only on a prior lookup.
- Passwords are hashed with Node's built-in asynchronous Argon2, variant `argon2id`: 19 MiB of memory, 2 passes, parallelism 1, a random salt for each password. The parameters are stored with the hash so that they can be raised later.
- The minimum Node.js version becomes 24.7.0, where built-in Argon2 was added.

### Login and sessions

- Login normalizes the email as registration does, but does not apply the password length rules.
- For an unknown email, login still runs one hash verification, so that response times are close.
- The token is a JWT signed with HS256 using `jose`. Its claims are only `sub` (Worker id), `iat`, `exp` and a random `jti`, which keeps two logins in the same second distinct.
- The token lives for 12 hours from login and is not extended. The lifetime is a constant in the code.
- The database stores the SHA-256 hash of the token, never the token itself.
- The client sends `Authorization: Bearer <token>`. Cookies are not used.
- Each protected request verifies the signature and expiry, accepting only HS256, and then finds the token hash in the database (ADR-0002).
- Logout deletes only the current session. The number of sessions is not limited.
- A successful login deletes all expired sessions.

### Rate limits

- Login: 10 failed attempts in 15 minutes per IP address. Only `INVALID_CREDENTIALS` counts as a failed attempt.
- Registration: 10 requests in an hour per IP address, whatever their outcome.
- Uses `express-rate-limit` with counters in process memory. Limits are checked before any password hashing.

## Testing Decisions

- A good test sends a request as a client would and checks the response. It does not call internal functions or depend on how modules are split.
- **Main seam: HTTP.** All authentication behavior is tested with `supertest` against the app factory and a real temporary SQLite database. Nothing inside is mocked. Prior art: the health check and app tests.
- **Existing seam: configuration loading.** `JWT_SECRET` rules are tested by passing an environment object. Prior art: the config tests.
- No new seams. Password hashing, sessions and the middleware have no unit tests of their own.
- Tests query the database directly only for what a response cannot show: that it holds hashes instead of the password and token, and that expired sessions are deleted.
- Protection by default is tested with a route that is added after the middleware and has no authentication code.
- Session expiry and rate limit windows are tested by controlling the clock, not by waiting.
- The test database helper must apply the migrations.
- Rate limit counters belong to one app instance, so tests do not affect each other.
- The existing test that expects `404` for an anonymous request to an unknown path changes to `401`, with a new `404` test for an authenticated Worker.

## Out of Scope

- Roles and permissions.
- Email verification.
- Changing or resetting a password.
- Blocking or deleting a Worker through the API.
- Logging out of all sessions at once.
- Refresh tokens and sliding sessions.
- Restricting who can register.

## Further Notes

Known limitations, to be stated in the README:

- Anyone who can reach the API can register and get full access. Close registration before exposing the API to the internet.
- Rate limits assume one server process without a reverse proxy. Behind a proxy, all clients would share one IP address and one limit.
- An account cannot be blocked and a password cannot be changed or reset through the API. Until then, delete the Worker and their sessions in the database.
