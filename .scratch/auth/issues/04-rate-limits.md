# 04: Limit login and registration attempts

**What to build:** Guessing passwords and registering accounts in bulk from one IP address run into `429 TOO_MANY_REQUESTS`, while normal logins are never limited. See the auth spec (`../spec.md`).

**Blocked by:** 02 (Log in and protect the API by default)

**Status:** done

- [x] After 10 `INVALID_CREDENTIALS` responses in 15 minutes, further login requests from that IP address give `429`, even with correct credentials.
- [x] Successful logins and `400` responses do not count towards the login limit.
- [x] After 10 registration requests in an hour, whatever their outcome, the next one from that IP address gives `429`.
- [x] A limited request runs no password hashing.
- [x] Requests work again after the window ends.
- [x] The two limits are independent, and other endpoints are not limited.
- [x] `429` uses the common error format.
- [x] Each app instance has its own counters.
- [x] The README describes the limits, the error code, and the assumption of one server process without a reverse proxy.
