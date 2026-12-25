# Stock keeping

Status: ready-for-agent

Uses the vocabulary of `GLOSSARY.md`. The storage of stock levels and quantities is recorded in ADR-0003 (stored stock level).

## Problem Statement

The shop has no reliable record of its stock. Workers cannot see how much of each Product is left, cannot find out why a quantity changed or who changed it, and can promise goods that are not there. The API knows its Workers, but nothing about the stock they work with.

## Solution

Workers keep a list of Products and record every change of the stock as a Movement: a Receipt when goods come in, an Issue when they go out. The API shows the current stock level of every Product and the full history of each one, including who recorded each Movement. An Issue larger than the stock level is rejected, so the stock level is never negative.

## User Stories

### Products

1. As a Worker, I want to create a Product with a name, SKU and unit, so that I can keep its stock.
2. As a Worker, I want a SKU to belong to only one Product, even if two requests arrive at the same moment, so that a SKU always identifies one Product.
3. As a Worker, I want letter case and spaces around a SKU to be ignored, so that `ab-1` and `AB-1` do not become two Products.
4. As a Worker, I want a SKU to accept only Latin letters, digits and a few separators, so that a Cyrillic letter that looks like a Latin one does not create a lookalike SKU.
5. As a Worker, I want to be told that a SKU is taken, so that I can look for the existing Product.
6. As a Worker, I want several Products to be able to share a name, so that I can name them as the shop does.
7. As a Worker, I want to choose the unit from a fixed list, so that the same unit is not written in several ways.
8. As a Worker, I want a new Product to start with a stock level of zero, so that its history explains its whole stock level.
9. As a Worker, I want to correct a Product's name or SKU, so that a typing mistake is not permanent.
10. As a Worker, I want a Product's unit to be unchangeable, so that old Movements keep their meaning.
11. As a Worker, I want a clear error that names the invalid field, so that I can correct my request.

### Stock levels

12. As a Worker, I want to see all Products with their stock levels in one request, so that I know what the shop has.
13. As a Worker, I want Products with a stock level of zero to be listed too, so that I see what has run out.
14. As a Worker, I want the list to be ordered by SKU, so that I can find a Product in it.
15. As a Worker, I want to see one Product with its stock level, so that I can check it quickly.
16. As a Worker, I want a stock level to include every recorded Movement at once, so that I never decide on old numbers.

### Receipts and Issues

17. As a Worker, I want to record a Receipt, so that goods that came in are added to the stock level.
18. As a Worker, I want to record an Issue, so that goods that left for any reason are subtracted.
19. As a Worker, I want an Issue larger than the stock level to be rejected as a whole, so that the records never show more goods leaving than there were.
20. As a Worker, I want that error to tell me the available quantity, so that I can correct the Issue.
21. As a Worker, I want to issue exactly everything that is left, so that the stock level can reach zero.
22. As a Worker, I want only one of two simultaneous Issues of the last piece to succeed, so that it is not issued twice.
23. As a Worker, I want to record fractions of a kilogram, litre or metre, so that I can record weighed and measured goods.
24. As a Worker, I want fractions of a piece to be rejected, so that a typing mistake does not get into the stock.
25. As a Worker, I want quantities that are zero, negative, too precise or too large to be rejected and not rounded, so that what is recorded is what I sent.
26. As a Worker, I want sums of fractions to be exact, so that the stock level does not drift from reality.
27. As a Worker, I want to add an optional comment to a Movement, so that I can note a reason or an invoice number.
28. As a Worker, I want to record the goods already on the shelves as a Receipt with a comment, so that I can start using the system.

### History

29. As a Worker, I want to see all Movements of a Product, newest first, so that I can find out why its stock level changed.
30. As a Worker, I want each Movement to show its type, quantity, comment, time and Worker, so that I know what happened and whom to ask.
31. As a shop owner, I want the Worker of a Movement to be taken from the session, so that nobody can record a Movement in another Worker's name.
32. As a shop owner, I want the time of a Movement to be set by the server, so that nobody can backdate it.
33. As a shop owner, I want Movements never to be changed or deleted, so that I can trust the history.
34. As a Worker, I want to correct a mistake with an opposite Movement, so that both the mistake and its correction stay visible.
35. As a Worker, I want to read a long history page by page, so that responses stay fast.
36. As a Worker, I want new Movements not to shift the pages I am reading, so that I neither miss nor repeat a Movement.

### Access and operations

37. As a shop owner, I want everything about the stock to require authentication, so that strangers cannot see or change it.
38. As a Worker, I want every Worker to have the same rights, so that anybody on shift can do the work.
39. As a shop owner, I want a Worker who recorded Movements to be impossible to delete, so that the history never loses its author.
40. As an operator, I want a documented way to block such a Worker, so that I can still close their access.
41. As an operator, I want the database itself to forbid a negative stock level, so that a bug cannot create one.
42. As a client developer, I want errors in the common format with stable codes, so that I can handle them without parsing messages.
43. As a client developer, I want quantities as ordinary JSON numbers, so that I do not need to know how they are stored.

## Implementation Decisions

### API contract

All endpoints are protected.

| Endpoint | Request | Success |
| --- | --- | --- |
| `POST /products` | `name`, `sku`, `unit` | `201` with the Product |
| `GET /products` | - | `200` with `products`: all Products ordered by SKU |
| `GET /products/:id` | - | `200` with the Product |
| `PATCH /products/:id` | `name`, `sku` or both | `200` with the Product |
| `POST /products/:id/receipts` | `quantity`, optional `comment` | `201` with the Movement |
| `POST /products/:id/issues` | `quantity`, optional `comment` | `201` with the Movement |
| `GET /products/:id/movements` | query `limit`, `before` | `200` with `movements` and `nextBefore` |

- **Product**: `id`, `name`, `sku`, `unit`, `stockLevel`.
- **Movement**: `id`, `type` (`receipt` or `issue`), `quantity` (always positive), `comment` (`null` if there is none), `createdAt` (ISO 8601 in UTC), `worker` with `id` and `email`.

New errors, in the existing format:

| Status | Code | When |
| --- | --- | --- |
| `400` | `VALIDATION_ERROR` | Invalid fields or query parameters; `message` names them |
| `404` | `NOT_FOUND` | There is no such Product, or the id is not a positive integer |
| `409` | `SKU_TAKEN` | Another Product has this SKU |
| `409` | `INSUFFICIENT_STOCK` | The Issue exceeds the stock level; `message` gives the available quantity |

### Product rules

- `name` is trimmed and then has 1-200 characters, without restrictions on which. Names may repeat.
- `sku` is trimmed and uppercased, and then has 1-50 characters: Latin letters, digits, `-`, `_`, `.` and `/`. Uniqueness relies on the database constraint, as with a Worker's email.
- `unit` is one of `piece`, `kg`, `l`, `m`. The list is fixed in the code.
- An update needs at least one of `name` and `sku`. An update that contains `unit` or `stockLevel` is rejected with `VALIDATION_ERROR` instead of being silently ignored. So is creating a Product with `stockLevel`.
- Saving a Product with its own current SKU is not a conflict.

### Movement rules

- `quantity` is a JSON number greater than 0 and at most 1,000,000. It has at most 3 decimal places, and none for `piece`. It is never rounded.
- `comment` is trimmed and has at most 500 characters. An empty one is stored as absent.
- The Worker comes from the session and the time from the server. The request cannot set either.
- There are no endpoints to change or delete a Movement.

### Recording a Movement

- The Movement and the new stock level are saved in one transaction: both or neither.
- An Issue subtracts with one conditional update that succeeds only if the stock level is sufficient. It is not a read followed by a write (ADR-0003).
- A rejected Issue leaves no trace in the history.

### History pages

- Ordered by `id`, newest first.
- `limit` is an integer from 1 to 100, 50 by default. `before` is a Movement id: only Movements with a smaller id are returned.
- `nextBefore` is the value of `before` for the next page, or `null` on the last page.
- A Product without Movements gives an empty list. An unknown Product gives `404`.

### Schema

- **Product**: id, name, unique SKU, unit, stock level, creation time.
- **Movement**: id, Product, Worker, type, quantity, optional comment, creation time, with an index that serves a Product's history.
- Quantities are stored as whole thousandths of the unit. The stock level is a `BigInt` with zero as its default (ADR-0003).
- The migration has hand-written `CHECK` constraints: the stock level is not negative, and a Movement's quantity is positive.
- The database refuses to delete a Worker or a Product that has Movements. Deleting a Worker without Movements still deletes their sessions.

### Modules

- **Products** (new): creating, updating and showing Products with their stock levels.
- **Movements** (new): recording Receipts and Issues, and the history. It is the only module that changes a stock level.
- **Quantity** (new): converts between API numbers and stored thousandths, and checks precision. Nothing else knows about thousandths.
- **Validation**: also parses query parameters, with the same error format as bodies.
- **App**: mounts the new routes after the authentication middleware.

### Blocking a Worker

The README currently advises deleting a Worker to block them. That no longer works for a Worker with Movements, so the advice changes: in the database, first replace the password hash with one that matches no known password, then delete the Worker's sessions. The new hash must be well-formed, for example the hash of a random password that nobody keeps: a malformed one makes login answer `500` instead of `401`. The README gives a ready way to do this.

## Testing Decisions

- A good test sends a request as a client would and checks the response. It does not call internal functions or depend on how modules are split.
- **Only seam: HTTP.** All behavior is tested with `supertest` against the app factory and a real temporary SQLite database, with nothing mocked. Prior art: the registration, login and logout tests, and their helpers that create a migrated database, register a Worker and log in.
- No new seams. Quantity conversion and the modules have no unit tests of their own; exact sums are tested through Receipts of `0.1` and `0.2`.
- Tests use the database directly only for what HTTP cannot show: that it refuses a negative stock level and refuses to delete a Worker with Movements.
- Simultaneous Issues are tested by sending several requests at once for a stock level that covers only some of them, then checking the number of successes, the final stock level and the history.
- After a rejected Issue, tests check that both the stock level and the history are unchanged.
- The Worker in the history is tested with two Workers who record Movements of one Product.
- Every new endpoint is checked to give `401` without a token.

## Out of Scope

- Several warehouses or locations.
- Documents with several lines, such as supplier invoices.
- Changing or deleting a Movement, and backdating.
- Deleting or archiving a Product.
- Unit conversion and units outside the fixed list.
- A structured reason for a Movement.
- Search, filters and pages in the Product list.
- The stock level after each Movement in the history.
- Protection against repeated requests, such as an `Idempotency-Key` header.
- Prices, suppliers and customers.
- Roles and permissions.
- Blocking a Worker through the API.

## Further Notes

Known limitations, to be stated in the README:

- A repeated request records a second Movement. If a response is lost, check the history before sending the request again; correct a duplicate with an opposite Movement.
- The unit of a Product cannot be changed. If it was chosen wrongly, issue the remaining stock and create a new Product with another SKU.
- A Product cannot be deleted, so one created by mistake stays in the list.
