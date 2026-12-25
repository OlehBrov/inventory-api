# Stay on Prisma 7 for SQLite

We use Prisma 7 (`prisma`, `@prisma/client` and `@prisma/adapter-better-sqlite3`, pinned to exact 7.10.1) even though `prisma@latest` is 8.x. As of December 2026, Prisma 8 supports SQLite only through the early-access package `@prisma/orm-sqlite`, and `@prisma/client` has no 8.x release. Do not follow the CLI's "update available" notice; revisit this decision once Prisma 8 has stable SQLite support.
