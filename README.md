# Inventory API

Inventory API for a small shop. For now it has Worker registration, login, logout, a list of Products, Receipts and Issues that change their stock levels, the history of each Product, and a health check.

Stack: TypeScript, Express, Prisma, SQLite.

## Getting started

Requires Node.js 24.7.0 or newer.

```sh
npm install
cp .env.example .env
```

Generate a signing secret and set it as `JWT_SECRET` in `.env`:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
```

Then create the database and start the server:

```sh
npm run db:deploy
npm run dev
```

`npm run db:deploy` applies the migrations and creates the database file if it does not exist. Run it again after pulling new migrations.

Then open <http://localhost:3000/health>.

## Configuration

Set in `.env` or in the environment. The server does not start if a value is invalid.

| Variable       | Required | Description                                                                                          |
| -------------- | -------- | ---------------------------------------------------------------------------------------------------- |
| `PORT`         | no       | HTTP port, `3000` by default                                                                         |
| `DATABASE_URL` | yes      | SQLite file URL, for example `file:./data/dev.db`                                                    |
| `JWT_SECRET`   | yes      | Secret that signs the tokens, at least 32 characters. Keep it private. Changing it ends all sessions |

## Commands

| Command              | Description                                |
| -------------------- | ------------------------------------------ |
| `npm run dev`        | Start the server and restart it on changes |
| `npm run build`      | Compile to `dist/`                         |
| `npm start`          | Start the compiled server                  |
| `npm test`           | Run the tests                              |
| `npm run typecheck`  | Check types                                |
| `npm run lint`       | Check code style                           |
| `npm run format`     | Fix code style                             |
| `npm run db:migrate` | Create and apply migrations in development |
| `npm run db:deploy`  | Apply existing migrations                  |

## API

### Authentication

Every endpoint requires a token unless its description says that it is public. Log in to get one and send it with each request:

```
Authorization: Bearer <token>
```

Without a valid token the response is `401 UNAUTHORIZED`, also for paths that do not exist. The response is the same whether the token is missing, invalid, expired or revoked.

Endpoints are protected by default: in `src/app.ts`, everything mounted after the `authenticate` middleware requires a token without any code of its own. To make an endpoint public, mount it before the middleware.

### Rate limits

Login and registration are limited for each IP address, separately from each other. Other endpoints are not limited.

| Endpoint              | Limit                            | What counts                                                              |
| --------------------- | -------------------------------- | ------------------------------------------------------------------------ |
| `POST /auth/login`    | 10 failed attempts in 15 minutes | Every request, until it gets a response other than `INVALID_CREDENTIALS` |
| `POST /auth/register` | 10 requests in an hour           | Every request, whatever its outcome                                      |

Over the limit the response is `429 TOO_MANY_REQUESTS`, for login even with correct credentials, until the window ends. The window starts with the first request and does not move.

- Successful logins and other errors therefore do not use up the login limit. Requests still in progress do, so more than 10 logins at the same moment from one address can be limited. Requests that the client aborts get no response and keep counting.
- IPv6 addresses in the same /56 network share one limit.
- The counters are kept in the memory of the server process: a restart resets them.

### Endpoints

`GET /health` checks that the server can query the database. It is public.

| Status | Body                 | Meaning                     |
| ------ | -------------------- | --------------------------- |
| `200`  | `{"status":"ok"}`    | Everything works            |
| `503`  | `{"status":"error"}` | The database is unavailable |

`POST /auth/register` creates a Worker account. It is public.

```json
{ "email": "worker@example.com", "password": "correct horse battery" }
```

- `email` is trimmed and lowercased, and can belong to only one account.
- `password` has 12-128 characters and must not equal the email, ignoring case and spaces around it. Any characters are allowed, and spaces around it are kept.

| Status | Body or error code                      | Meaning                              |
| ------ | --------------------------------------- | ------------------------------------ |
| `201`  | `{"id":1,"email":"worker@example.com"}` | The Worker is registered             |
| `400`  | `VALIDATION_ERROR`                      | Invalid fields; `message` names them |
| `409`  | `EMAIL_TAKEN`                           | The email is already registered      |

`POST /auth/login` starts a session and returns its token. It is public.

```json
{ "email": "worker@example.com", "password": "correct horse battery" }
```

- The letter case of `email` and spaces around it are ignored.
- The token works for 12 hours after login. A Worker can have several sessions at once, for example on a phone and a computer.

| Status | Body or error code    | Meaning                                                    |
| ------ | --------------------- | ---------------------------------------------------------- |
| `200`  | `{"token":"<token>"}` | The Worker is logged in                                    |
| `400`  | `VALIDATION_ERROR`    | Invalid fields; `message` names them                       |
| `401`  | `INVALID_CREDENTIALS` | The email or password is wrong; which one is not disclosed |

`POST /auth/logout` ends the current session, so its token stops working at once. The Worker's other sessions continue. The request needs no body.

| Status | Body or error code | Meaning                                           |
| ------ | ------------------ | ------------------------------------------------- |
| `204`  | empty              | The Worker is logged out                          |
| `401`  | `UNAUTHORIZED`     | The token is missing, invalid, expired or revoked |

`GET /auth/me` shows the logged-in Worker.

| Status | Body or error code                      | Meaning                                           |
| ------ | --------------------------------------- | ------------------------------------------------- |
| `200`  | `{"id":1,"email":"worker@example.com"}` | The token is valid                                |
| `401`  | `UNAUTHORIZED`                          | The token is missing, invalid, expired or revoked |

`POST /products` creates a Product. Its stock level starts at `0`.

```json
{ "name": "Green tea", "sku": "TEA-1", "unit": "kg" }
```

- `name` is trimmed and then has 1-200 characters. Several Products can share a name.
- `sku` is trimmed and uppercased, and can belong to only one Product. It has 1-50 characters: Latin letters, digits, `-`, `_`, `.` and `/`.
- `unit` is `piece`, `kg`, `l` or `m`.
- `stockLevel` cannot be set: a request that contains it is rejected.

| Status | Body or error code                                                     | Meaning                              |
| ------ | ---------------------------------------------------------------------- | ------------------------------------ |
| `201`  | `{"id":1,"name":"Green tea","sku":"TEA-1","unit":"kg","stockLevel":0}` | The Product is created               |
| `400`  | `VALIDATION_ERROR`                                                     | Invalid fields; `message` names them |
| `409`  | `SKU_TAKEN`                                                            | Another Product has this SKU         |

`GET /products` shows all Products ordered by SKU, including those with a stock level of `0`.

| Status | Body                                                                                  | Meaning      |
| ------ | ------------------------------------------------------------------------------------- | ------------ |
| `200`  | `{"products":[{"id":1,"name":"Green tea","sku":"TEA-1","unit":"kg","stockLevel":0}]}` | All Products |

`GET /products/:id` shows one Product.

| Status | Body or error code                                                     | Meaning                                                       |
| ------ | ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| `200`  | `{"id":1,"name":"Green tea","sku":"TEA-1","unit":"kg","stockLevel":0}` | The Product                                                   |
| `404`  | `NOT_FOUND`                                                            | There is no such Product, or the id is not a positive integer |

`PATCH /products/:id` changes the name or SKU of a Product, or both.

```json
{ "name": "Green tea", "sku": "TEA-1" }
```

- At least one of `name` and `sku` is required. A field that is not sent keeps its value.
- `name` and `sku` follow the same rules as when creating a Product. The Product's own current SKU is accepted.
- `unit` and `stockLevel` cannot be changed: a request that contains either is rejected and changes nothing. If the unit was chosen wrongly, see [Known limitations](#known-limitations).

| Status | Body or error code                                                     | Meaning                                                       |
| ------ | ---------------------------------------------------------------------- | ------------------------------------------------------------- |
| `200`  | `{"id":1,"name":"Green tea","sku":"TEA-1","unit":"kg","stockLevel":0}` | The updated Product                                           |
| `400`  | `VALIDATION_ERROR`                                                     | Invalid fields; `message` names them                          |
| `404`  | `NOT_FOUND`                                                            | There is no such Product, or the id is not a positive integer |
| `409`  | `SKU_TAKEN`                                                            | Another Product has this SKU                                  |

`POST /products/:id/receipts` records a Receipt: a quantity of the Product came in, and its stock level grows by exactly that quantity.

```json
{ "quantity": 1.5, "comment": "Invoice 42" }
```

- `quantity` is a number in the Product's unit, greater than 0 and at most 1,000,000. It can have up to 3 decimal places, or none if the unit is `piece`. Any other quantity is rejected, not rounded.
- `comment` is optional. It is trimmed and then has at most 500 characters. An empty one is saved as `null`.
- The Worker is the logged-in one and the time is the server's. The request cannot set them: such fields are ignored.
- To enter the opening stock, the goods already on the shelves when you start using the system, create each Product and record its quantity as a Receipt with a comment such as `Opening stock`.
- Every request records a new Receipt, also when it repeats an earlier one. See [Known limitations](#known-limitations).

| Status | Body or error code | Meaning                                                       |
| ------ | ------------------ | ------------------------------------------------------------- |
| `201`  | the Movement       | The Receipt is recorded                                       |
| `400`  | `VALIDATION_ERROR` | Invalid fields; `message` names them                          |
| `404`  | `NOT_FOUND`        | There is no such Product, or the id is not a positive integer |

The response is the recorded Movement:

```json
{
  "id": 1,
  "type": "receipt",
  "quantity": 1.5,
  "comment": "Invoice 42",
  "createdAt": "2026-01-01T08:00:00.000Z",
  "worker": { "id": 1, "email": "worker@example.com" }
}
```

`POST /products/:id/issues` records an Issue: a quantity of the Product left the stock for any reason, and its stock level falls by exactly that quantity.

```json
{ "quantity": 1.5, "comment": "Damaged" }
```

- `quantity`, `comment`, the Worker and the time follow the same rules as in a Receipt.
- An Issue of the whole stock level is accepted and leaves `0`. A larger one is rejected as a whole and records nothing, so the stock level is never negative, also when several requests arrive at the same moment.
- Every request records a new Issue, also when it repeats an earlier one. See [Known limitations](#known-limitations).

| Status | Body or error code   | Meaning                                                                   |
| ------ | -------------------- | ------------------------------------------------------------------------- |
| `201`  | the Movement         | The Issue is recorded; the Movement's `type` is `issue`                   |
| `400`  | `VALIDATION_ERROR`   | Invalid fields; `message` names them                                      |
| `404`  | `NOT_FOUND`          | There is no such Product, or the id is not a positive integer             |
| `409`  | `INSUFFICIENT_STOCK` | The Issue exceeds the stock level; `message` gives the available quantity |

Movements cannot be changed or deleted. To correct a mistake or a duplicate, record an opposite Movement of the same quantity, with a comment that explains it: an Issue corrects a Receipt, and a Receipt corrects an Issue. If the quantity was wrong, record the right Movement too. Of these two, record the Receipt first, so that the stock level covers the Issue. Both the mistake and its correction stay in the history.

`GET /products/:id/movements` shows the history of a Product: its Movements, newest first, page by page.

| Query parameter | Default         | Description                                                                         |
| --------------- | --------------- | ----------------------------------------------------------------------------------- |
| `limit`         | `50`            | The most Movements on a page: an integer from 1 to 100                              |
| `before`        | from the newest | A Movement id, a positive integer: only Movements with a smaller id are on the page |

| Status | Body or error code                   | Meaning                                                       |
| ------ | ------------------------------------ | ------------------------------------------------------------- |
| `200`  | `{"movements":[],"nextBefore":null}` | A page of the history, empty if there are no Movements        |
| `400`  | `VALIDATION_ERROR`                   | Invalid query parameters; `message` names them                |
| `404`  | `NOT_FOUND`                          | There is no such Product, or the id is not a positive integer |

Each Movement shows who recorded it:

```json
{
  "movements": [
    {
      "id": 7,
      "type": "receipt",
      "quantity": 1.5,
      "comment": "Invoice 42",
      "createdAt": "2026-01-01T08:00:00.000Z",
      "worker": { "id": 1, "email": "worker@example.com" }
    }
  ],
  "nextBefore": 7
}
```

To read all pages, send the first request without `before`. While `nextBefore` is not `null`, send its value as `before` in the next request, for example `GET /products/1/movements?before=7`. A `nextBefore` of `null` means that this was the last page. Movements recorded while you read do not shift the pages: none is repeated or skipped. To see the new ones, start again without `before`.

### Errors

Other errors share one format:

```json
{ "error": { "code": "NOT_FOUND", "message": "Resource not found" } }
```

Codes that are not specific to one endpoint (the ones about the body apply only to endpoints that accept it):

| Status | Code                | Meaning                                                                     |
| ------ | ------------------- | --------------------------------------------------------------------------- |
| `400`  | `INVALID_JSON`      | The body is not valid JSON                                                  |
| `400`  | `BAD_REQUEST`       | The request is malformed in another way, e.g. an unsupported encoding       |
| `401`  | `UNAUTHORIZED`      | A protected endpoint or an unknown path was requested without a valid token |
| `404`  | `NOT_FOUND`         | The path or the requested record does not exist                             |
| `413`  | `PAYLOAD_TOO_LARGE` | The body is larger than 100 KB                                              |
| `429`  | `TOO_MANY_REQUESTS` | Too many failed logins or registrations from one IP address                 |
| `500`  | `INTERNAL_ERROR`    | Unexpected server error                                                     |

## Blocking a Worker

Do not delete the Worker: the database refuses to delete one who has recorded Movements. Instead, replace their password hash with a random one that matches no known password, then delete their sessions. Save this as `block-worker.sql`, with the Worker's email in lower case in both places:

```sql
UPDATE "Worker"
SET "passwordHash" = '$argon2id$v=19$m=19456,t=2,p=1$'
  || hex(randomblob(16)) || '$' || hex(randomblob(32))
WHERE "email" = 'worker@example.com';

DELETE FROM "Session"
WHERE "workerId" = (
  SELECT "id" FROM "Worker" WHERE "email" = 'worker@example.com'
);
```

Then run it on the database from `DATABASE_URL`:

```sh
npx prisma db execute --file block-worker.sql
```

The Worker's tokens then give `401 UNAUTHORIZED` and login gives `401 INVALID_CREDENTIALS`. The command does not report whether it found the Worker, so check the email carefully.

Do not write a hash by hand: a malformed one makes login respond with `500` instead of `401`.

## Known limitations

- Registration is open: anyone who can reach the API can create an account. Close registration before exposing the API to the internet.
- Rate limits assume one server process without a reverse proxy. Behind a proxy, all clients would share one IP address and one limit; with several processes, each would count separately.
- Blocking an account and changing or resetting a password are not available through the API. Until then, [block a Worker in the database](#blocking-a-worker).
- A repeated request records a second Movement. If a response is lost, check the [Product's history](#endpoints), not its stock level, before sending the request again: another Worker's Movement can change the stock level too. Correct a duplicate with an [opposite Movement](#endpoints).
- The unit of a Product cannot be changed. If it was chosen wrongly, first issue the remaining stock, then create a new Product with another SKU and the right unit. To give the new Product the original SKU, first change the SKU of the wrong one with `PATCH /products/:id`.
- A Product cannot be deleted, so one created by mistake stays in the list.

## Decisions

Architecture decisions are in [`docs/adr/`](docs/adr/).
