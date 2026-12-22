-- Simplification : calendrier (DayEntry), charges fixes (FixedCost), épargne automatique, piliers Kakeibo.
-- ADDITIVE : rien n'est supprimé. Pages retirées (signaux, revues, succession) : leurs tables restent intactes (archives).
-- Annulation : rollback.sql dans ce dossier.

CREATE TABLE "DayEntry" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "date" TEXT NOT NULL, "year" INTEGER NOT NULL, "month" INTEGER NOT NULL,
  "group" TEXT NOT NULL, "category" TEXT NOT NULL, "subCategory" TEXT NOT NULL DEFAULT '', "amount" DOUBLE PRECISION NOT NULL, "note" TEXT,
  "projectId" TEXT, "projectLineId" TEXT, "accountId" TEXT, "fixedCostId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "DayEntry_pkey" PRIMARY KEY ("id"));
CREATE INDEX "DayEntry_userId_year_month_idx" ON "DayEntry"("userId", "year", "month");
CREATE INDEX "DayEntry_userId_projectId_idx" ON "DayEntry"("userId", "projectId");
ALTER TABLE "DayEntry" ADD CONSTRAINT "DayEntry_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "FixedCost" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "name" TEXT NOT NULL, "category" TEXT NOT NULL, "amount" DOUBLE PRECISION NOT NULL,
  "dayOfMonth" INTEGER NOT NULL, "frequency" TEXT NOT NULL DEFAULT 'monthly', "startYear" INTEGER NOT NULL, "startMonth" INTEGER NOT NULL, "endDate" TEXT,
  "debtId" TEXT, "autoPaid" BOOLEAN NOT NULL DEFAULT false, "provision" BOOLEAN NOT NULL DEFAULT false, "overrides" JSONB,
  "confirmed" BOOLEAN NOT NULL DEFAULT false, "archived" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "FixedCost_pkey" PRIMARY KEY ("id"));
CREATE INDEX "FixedCost_userId_idx" ON "FixedCost"("userId");
ALTER TABLE "FixedCost" ADD CONSTRAINT "FixedCost_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "MonthEntry" ADD COLUMN "undated" DOUBLE PRECISION;
ALTER TABLE "MonthBalance" ADD COLUMN "accountBalances" JSONB;
ALTER TABLE "MonthBalance" ADD COLUMN "confirmedAt" TIMESTAMP(3);
ALTER TABLE "MonthFlow" ADD COLUMN "expectedIncome" DOUBLE PRECISION;
ALTER TABLE "MonthFlow" ADD COLUMN "savingsGoal" DOUBLE PRECISION;
ALTER TABLE "MonthFlow" ADD COLUMN "startConfirmedAt" TIMESTAMP(3);
ALTER TABLE "MonthFlow" ADD COLUMN "reflection" JSONB;
ALTER TABLE "Category" ADD COLUMN "pillar" TEXT;
ALTER TABLE "Category" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;

-- Catégories « Épargne » saisies à la main : archivées (historique intact, utilisé seulement pour les mois sans soldes,
-- marqué « Historique (méthode ancienne) »). L'épargne est désormais calculée à partir de ce que vous détenez.
UPDATE "Category" SET "archived" = true WHERE "group" = 'epargne';
