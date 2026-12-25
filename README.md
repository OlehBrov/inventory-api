# Inventory API

Inventory API for a small shop. For now it is a project skeleton: a server, a database connection and `GET /health`.

Stack: TypeScript, Express, Prisma, SQLite.

## Getting started

Requires Node.js 24 or newer.

```sh
npm install
cp .env.example .env
npm run dev
```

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

There are no migrations yet: the first one comes with the first table.

## API

`GET /health` checks that the server can query the database.

| Status | Body                 | Meaning                     |
| ------ | -------------------- | --------------------------- |
| `200`  | `{"status":"ok"}`    | Everything works            |
| `503`  | `{"status":"error"}` | The database is unavailable |

Other errors share one format:

```json
{ "error": { "code": "NOT_FOUND", "message": "Resource not found" } }
```

## Decisions

Architecture decisions are in [`docs/adr/`](docs/adr/).
