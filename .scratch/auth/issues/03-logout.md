# 03: Log out

**What to build:** A Worker logs out through `POST /auth/logout`, and the token stops working at once. Their sessions on other devices continue. See the auth spec (`../spec.md`) and ADR-0002 (revocable JWT sessions).

**Blocked by:** 02 (Log in and protect the API by default)

**Status:** ready-for-agent

- [ ] A request with a valid token gives `204` with an empty body and deletes that session from the database.
- [ ] The same token then gives `401 UNAUTHORIZED` on any protected endpoint, including logout.
- [ ] The Worker's other sessions and other Workers' sessions keep working.
- [ ] A request without a valid token gives `401 UNAUTHORIZED`.
- [ ] The README describes the endpoint and states that blocking an account and changing or resetting a password are not available through the API.
