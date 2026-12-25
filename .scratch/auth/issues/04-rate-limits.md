# 04: Limit login and registration attempts

**What to build:** Guessing passwords and registering accounts in bulk from one IP address run into `429 TOO_MANY_REQUESTS`, while normal logins are never limited. See the auth spec (`../spec.md`).

**Blocked by:** 02 (Log in and protect the API by default)

**Status:** ready-for-agent

- [ ] After 10 `INVALID_CREDENTIALS` responses in 15 minutes, further login requests from that IP address give `429`, even with correct credentials.
- [ ] Successful logins and `400` responses do not count towards the login limit.
- [ ] After 10 registration requests in an hour, whatever their outcome, the next one from that IP address gives `429`.
- [ ] A limited request runs no password hashing.
- [ ] Requests work again after the window ends.
- [ ] The two limits are independent, and other endpoints are not limited.
- [ ] `429` uses the common error format.
- [ ] Each app instance has its own counters.
- [ ] The README describes the limits, the error code, and the assumption of one server process without a reverse proxy.
