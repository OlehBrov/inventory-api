# 04: See a Product's Movements

**What to build:** A Worker reads the history of a Product, newest Movements first and page by page, and sees who recorded each one. See the stock spec (`../spec.md`).

**Blocked by:** 03 (Record a Receipt)

**Status:** done

- [x] `GET /products/:id/movements` gives `200` with `movements`, newest first, each with `id`, `type`, `quantity`, `comment`, `createdAt`, and `worker` with `id` and `email`.
- [x] Movements recorded by two Workers each show their own Worker.
- [x] Only the requested Product's Movements are returned.
- [x] `limit` is an integer from 1 to 100, 50 by default. `before` is a positive integer: only Movements with a smaller id are returned.
- [x] `nextBefore` leads to the next page and is `null` on the last page, also when the last page is exactly full.
- [x] A Movement recorded between two page requests neither repeats nor hides a Movement on the next page.
- [x] Invalid `limit` or `before` gives `400 VALIDATION_ERROR` with a message that names the parameter.
- [x] A Product without Movements gives an empty list and a `nextBefore` of `null`.
- [x] An unknown Product id, or one that is not a positive integer, gives `404 NOT_FOUND`.
- [x] The endpoint gives `401 UNAUTHORIZED` without a valid token.
- [x] The README describes the endpoint and how to read all pages.
- [x] The README advice for a lost response (Known limitations) says to check the Product's history, not its stock level, before sending the request again.
