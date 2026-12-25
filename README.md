# Inventory API

Inventory API for a small shop. For now it has Worker registration, login, logout, a list of Products and a health check.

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

## Known limitations

- Registration is open: anyone who can reach the API can create an account. Close registration before exposing the API to the internet.
- Rate limits assume one server process without a reverse proxy. Behind a proxy, all clients would share one IP address and one limit; with several processes, each would count separately.
- Blocking an account and changing or resetting a password are not available through the API. Until then, delete the Worker and their sessions in the database.
- The unit of a Product cannot be changed. If it was chosen wrongly, create a new Product with another SKU and the right unit. To give the new Product the original SKU, first change the SKU of the wrong one with `PATCH /products/:id`.
- A Product cannot be deleted, so one created by mistake stays in the list.

## Decisions

Architecture decisions are in [`docs/adr/`](docs/adr/).
