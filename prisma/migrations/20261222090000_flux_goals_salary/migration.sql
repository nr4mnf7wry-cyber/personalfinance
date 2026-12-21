-- Flux, Projets & objectifs, salaire mensuel. Migration ADDITIVE : aucune colonne supprimée ni modifiée.
-- Annulation : voir rollback.sql dans ce dossier.

-- Objectifs : nouveaux champs (les objectifs existants deviennent des projets à cible fixe)
ALTER TABLE "Goal" ADD COLUMN "type" TEXT NOT NULL DEFAULT 'project';
ALTER TABLE "Goal" ADD COLUMN "targetMode" TEXT NOT NULL DEFAULT 'fixed';
ALTER TABLE "Goal" ADD COLUMN "reserveMonths" DOUBLE PRECISION;
ALTER TABLE "Goal" ADD COLUMN "period" TEXT;
ALTER TABLE "Goal" ADD COLUMN "priority" INTEGER NOT NULL DEFAULT 3;
ALTER TABLE "Goal" ADD COLUMN "fundingSource" TEXT;
ALTER TABLE "Goal" ADD COLUMN "currentMode" TEXT NOT NULL DEFAULT 'auto';
ALTER TABLE "Goal" ADD COLUMN "currentAmount" DOUBLE PRECISION;
ALTER TABLE "Goal" ADD COLUMN "monthlyPlanned" DOUBLE PRECISION;
ALTER TABLE "Goal" ADD COLUMN "expectedReturnPct" DOUBLE PRECISION;
ALTER TABLE "Goal" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'preparation';
ALTER TABLE "Goal" ADD COLUMN "linkedCategory" TEXT;
ALTER TABLE "Goal" ADD COLUMN "debtId" TEXT;
ALTER TABLE "Goal" ADD COLUMN "closedAt" TIMESTAMP(3);
ALTER TABLE "Goal" ADD COLUMN "closingSummary" JSONB;
ALTER TABLE "Goal" ADD COLUMN "archived" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "GoalLine" ("id" TEXT NOT NULL, "goalId" TEXT NOT NULL, "name" TEXT NOT NULL, "budget" DOUBLE PRECISION, "order" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "GoalLine_pkey" PRIMARY KEY ("id"));
CREATE INDEX "GoalLine_goalId_idx" ON "GoalLine"("goalId");
ALTER TABLE "GoalLine" ADD CONSTRAINT "GoalLine_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "GoalContribution" ("id" TEXT NOT NULL, "goalId" TEXT NOT NULL, "year" INTEGER NOT NULL, "month" INTEGER NOT NULL, "amount" DOUBLE PRECISION NOT NULL,
  "source" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "GoalContribution_pkey" PRIMARY KEY ("id"));
CREATE INDEX "GoalContribution_goalId_year_month_idx" ON "GoalContribution"("goalId", "year", "month");
ALTER TABLE "GoalContribution" ADD CONSTRAINT "GoalContribution_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "MonthFlow" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "year" INTEGER NOT NULL, "month" INTEGER NOT NULL, "fixedConfirmed" DOUBLE PRECISION,
  "distributedAt" TIMESTAMP(3), "distribution" JSONB, CONSTRAINT "MonthFlow_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "MonthFlow_userId_year_month_key" ON "MonthFlow"("userId", "year", "month");
ALTER TABLE "MonthFlow" ADD CONSTRAINT "MonthFlow_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "SalaryLedger" ("id" TEXT NOT NULL, "userId" TEXT NOT NULL, "incomeYear" INTEGER NOT NULL, "dataEnc" TEXT NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "SalaryLedger_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "SalaryLedger_userId_incomeYear_key" ON "SalaryLedger"("userId", "incomeYear");
ALTER TABLE "SalaryLedger" ADD CONSTRAINT "SalaryLedger_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Catégories : limite indicative + budget fixe archivé
ALTER TABLE "Category" ADD COLUMN "softLimit" DOUBLE PRECISION;
ALTER TABLE "Category" ADD COLUMN "softLimitOn" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Category" ADD COLUMN "archivedBudget" DOUBLE PRECISION;

-- Saisie : projet lié
ALTER TABLE "MonthEntry" ADD COLUMN "projectId" TEXT;
ALTER TABLE "MonthEntry" ADD COLUMN "projectLineId" TEXT;

-- Migration des budgets (monthlyBudget reste intact : récupérable à tout moment)
--  variables : le budget devient une limite indicative, active puisque vous l'aviez fixée
UPDATE "Category" SET "softLimit" = "monthlyBudget", "softLimitOn" = true WHERE "group" = 'variables' AND "monthlyBudget" IS NOT NULL;
--  fixes : budget archivé (plus affiché ; les charges fixes viennent des Récurrents et de la saisie)
UPDATE "Category" SET "archivedBudget" = "monthlyBudget" WHERE "group" = 'fixes' AND "monthlyBudget" IS NOT NULL;
