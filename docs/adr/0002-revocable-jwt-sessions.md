# Revocable JWT sessions

Login issues one signed JWT that lives for 12 hours, and we store its SHA-256 hash in the database. Every protected request verifies the signature and expiry, then looks the hash up; logout deletes the row, so the token stops working at once. A stateless JWT would skip the lookup but stay valid until it expires, even after logout. Do not remove the lookup as an optimization: logout depends on it.

## Considered Options

- **Stateless JWT**: rejected because logout could not revoke a token.
- **Random opaque token, hash in the database**: just as revocable and needs no signing secret. We chose JWT anyway; its signature also lets us reject forged and expired tokens before querying the database.

## Consequences

- The server needs a `JWT_SECRET`. Changing it ends all sessions.
- Every protected request costs one database query, which is cheap with a local SQLite file.
