-- CreateTable
CREATE TABLE "Movement" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "productId" INTEGER NOT NULL,
    "workerId" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "quantity" BIGINT NOT NULL,
    "comment" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Movement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Movement_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    -- Written by hand: Prisma's schema cannot express it (ADR-0003).
    CONSTRAINT "Movement_quantity_check" CHECK ("quantity" > 0)
);

-- CreateIndex
CREATE INDEX "Movement_productId_id_idx" ON "Movement"("productId", "id");
