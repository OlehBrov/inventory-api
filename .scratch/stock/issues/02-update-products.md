# 02: Change a Product's name or SKU

**What to build:** A Worker corrects the name or SKU of an existing Product. Its unit and stock level cannot be changed this way. See the stock spec (`../spec.md`).

**Blocked by:** 01 (Create and view Products)

**Status:** done

- [x] `PATCH /products/:id` with `name`, `sku` or both gives `200` with the updated Product; a field that was not sent keeps its value.
- [x] `name` and `sku` follow the same rules as when creating a Product.
- [x] A request with neither `name` nor `sku` gives `400 VALIDATION_ERROR`.
- [x] A request that contains `unit` or `stockLevel` gives `400 VALIDATION_ERROR` with a message that names the field, and changes nothing.
- [x] Another Product's SKU gives `409 SKU_TAKEN`; the Product's own current SKU is accepted.
- [x] An unknown id, or one that is not a positive integer, gives `404 NOT_FOUND`.
- [x] The endpoint gives `401 UNAUTHORIZED` without a valid token.
- [x] The README describes the endpoint and what to do if the unit was chosen wrongly.
