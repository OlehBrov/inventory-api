# 05: Record an Issue

**What to build:** A Worker records that a quantity of a Product left the stock, and the stock level falls by exactly that quantity. An Issue larger than the stock level is rejected as a whole, so the stock level is never negative, even with simultaneous requests. See the stock spec (`../spec.md`) and ADR-0003 (stored stock level).

**Blocked by:** 03 (Record a Receipt), 04 (See a Product's Movements)

**Status:** ready-for-agent

- [ ] `POST /products/:id/issues` with a valid `quantity` gives `201` with the Movement, whose `type` is `issue` and whose `quantity` is positive.
- [ ] The Product then shows the decreased stock level, and the history shows the Issue together with the Receipts.
- [ ] An Issue of exactly the whole stock level succeeds and leaves `0`.
- [ ] An Issue larger than the stock level gives `409 INSUFFICIENT_STOCK` with the available quantity in the message. The stock level and the history stay unchanged.
- [ ] When simultaneous Issues together exceed the stock level, only as many succeed as the stock covers, the others give `409 INSUFFICIENT_STOCK`, and the final stock level matches the history.
- [ ] The stock level is reduced by one conditional update in the same transaction as the Movement, not by a read followed by a write.
- [ ] `quantity` and `comment` follow the same rules as in a Receipt.
- [ ] An unknown Product id, or one that is not a positive integer, gives `404 NOT_FOUND`.
- [ ] The endpoint gives `401 UNAUTHORIZED` without a valid token.
- [ ] The README describes the endpoint and how to correct a mistake or a duplicate with an opposite Movement.
- [ ] The README advice for a wrongly chosen unit (Known limitations) says to issue the remaining stock before creating the new Product.
