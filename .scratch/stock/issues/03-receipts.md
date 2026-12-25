# 03: Record a Receipt

**What to build:** A Worker records that a quantity of a Product came in, and the Product's stock level grows by exactly that quantity. The Movement keeps who recorded it and when. See the stock spec (`../spec.md`) and ADR-0003 (stored stock level).

**Blocked by:** 01 (Create and view Products)

**Status:** ready-for-agent

- [ ] `POST /products/:id/receipts` with a valid `quantity` gives `201` with the Movement: `id`, `type` of `receipt`, `quantity`, `comment`, `createdAt`, and `worker` with `id` and `email`.
- [ ] The Product then shows the increased stock level, both on its own and in the list.
- [ ] Fractions add up exactly: Receipts of `0.1` and `0.2` kg give a stock level of `0.3`.
- [ ] `quantity` must be a JSON number greater than 0 and at most 1,000,000, with at most 3 decimal places, and none for `piece`. Anything else gives `400 VALIDATION_ERROR` and is not rounded.
- [ ] The stock level can exceed 32-bit thousandths: several Receipts of 1,000,000 give the correct sum.
- [ ] `comment` is optional, trimmed and at most 500 characters; without one, or with an empty one, the Movement has `null`.
- [ ] The Worker comes from the session and the time from the server; a request cannot set either.
- [ ] The Movement and the new stock level are saved in one transaction.
- [ ] An unknown Product id, or one that is not a positive integer, gives `404 NOT_FOUND`.
- [ ] The endpoint gives `401 UNAUTHORIZED` without a valid token.
- [ ] The database refuses a Movement whose quantity is not positive, and refuses to delete a Worker or a Product that has Movements. Deleting a Worker without Movements still deletes their sessions.
- [ ] The README describes the endpoint, how to enter the opening stock, and that a repeated request records a second Movement.
- [ ] The README no longer advises deleting a Worker to block them. It gives a ready way to replace the password hash with a well-formed one that matches no known password and then delete the sessions. After following it, the Worker's old token gives `401 UNAUTHORIZED` and login gives `401 INVALID_CREDENTIALS`.
