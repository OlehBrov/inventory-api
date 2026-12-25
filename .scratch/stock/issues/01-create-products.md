# 01: Create and view Products

**What to build:** A Worker creates a Product with a name, SKU and unit, then sees it on its own and in the list of all Products, with a stock level of 0. See the stock spec (`../spec.md`) and ADR-0003 (stored stock level).

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `POST /products` with a valid `name`, `sku` and `unit` gives `201` with `id`, `name`, `sku`, `unit` and a `stockLevel` of `0`.
- [ ] `name` is trimmed and must then have 1-200 characters; two Products can share a name.
- [ ] `sku` is trimmed and uppercased, and must then have 1-50 characters: Latin letters, digits, `-`, `_`, `.` and `/`. A Cyrillic letter or an inner space is rejected.
- [ ] `unit` is one of `piece`, `kg`, `l`, `m`.
- [ ] Invalid fields, and a request that contains `stockLevel`, give `400 VALIDATION_ERROR` with a message that names the field.
- [ ] A SKU that is already used, also in another letter case, gives `409 SKU_TAKEN`. Of two simultaneous requests with one SKU, exactly one succeeds.
- [ ] `GET /products` gives `200` with all Products under `products`, ordered by SKU, including those with a stock level of 0.
- [ ] `GET /products/:id` gives the Product. An unknown id, or one that is not a positive integer, gives `404 NOT_FOUND`.
- [ ] The database refuses a negative stock level, and the stock level is stored as `BigInt` thousandths.
- [ ] Each of these endpoints gives `401 UNAUTHORIZED` without a valid token.
- [ ] The README describes the endpoints and the limitation that a Product cannot be deleted.
