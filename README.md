# Inventory API

Inventory API for a small shop. For now it has Worker registration and a health check.

Stack: TypeScript, Express, Prisma, SQLite.

## Getting started

Requires Node.js 24.7.0 or newer.

```sh
npm install
cp .env.example .env
npm run db:deploy
npm run dev
```

`npm run db:deploy` applies the migrations and creates the database file if it does not exist. Run it again after pulling new migrations.

Then open <http://localhost:3000/health>.

## Configuration

Set in `.env` or in the environment. The server does not start if a value is invalid.

| Variable       | Required | Description                                       |
| -------------- | -------- | ------------------------------------------------- |
| `PORT`         | no       | HTTP port, `3000` by default                      |
| `DATABASE_URL` | yes      | SQLite file URL, for example `file:./data/dev.db` |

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

`GET /health` checks that the server can query the database.

| Status | Body                 | Meaning                     |
| ------ | -------------------- | --------------------------- |
| `200`  | `{"status":"ok"}`    | Everything works            |
| `503`  | `{"status":"error"}` | The database is unavailable |

`POST /auth/register` creates a Worker account. It needs no authentication.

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

### Errors

Other errors share one format:

```json
{ "error": { "code": "NOT_FOUND", "message": "Resource not found" } }
```

Codes that are not specific to one endpoint (the ones about the body apply only to endpoints that accept it):

| Status | Code                | Meaning                                                               |
| ------ | ------------------- | --------------------------------------------------------------------- |
| `400`  | `INVALID_JSON`      | The body is not valid JSON                                            |
| `400`  | `BAD_REQUEST`       | The request is malformed in another way, e.g. an unsupported encoding |
| `404`  | `NOT_FOUND`         | The path does not exist                                               |
| `413`  | `PAYLOAD_TOO_LARGE` | The body is larger than 100 KB                                        |
| `500`  | `INTERNAL_ERROR`    | Unexpected server error                                               |

## Known limitations

- Registration is open: anyone who can reach the API can create an account. Close registration before exposing the API to the internet.

## Decisions

Architecture decisions are in [`docs/adr/`](docs/adr/).
