-- Planificateur (Saisie et Plan > Ce mois) : dépenses prévues datées ou « à planifier », jour de versement des objectifs.
-- ADDITIVE : aucune donnée existante n'est modifiée. Annulation : rollback.sql dans ce dossier.

CREATE TABLE "PlannedItem" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "year" INTEGER NOT NULL, "month" INTEGER NOT NULL, "date" TEXT,
  "name" TEXT NOT NULL, "group" TEXT NOT NULL, "category" TEXT NOT NULL, "amount" DOUBLE PRECISION NOT NULL, "projectId" TEXT, "paidEntryId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "PlannedItem_pkey" PRIMARY KEY ("id"));
CREATE INDEX "PlannedItem_userId_year_month_idx" ON "PlannedItem"("userId", "year", "month");
ALTER TABLE "PlannedItem" ADD CONSTRAINT "PlannedItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Goal" ADD COLUMN "contributionDay" INTEGER;
ALTER TABLE "Goal" ADD COLUMN "contributionOverrides" JSONB;
