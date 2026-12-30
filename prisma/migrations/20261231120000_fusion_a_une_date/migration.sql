-- Compte à deux à partir d'une date : avant, chacun garde ses chiffres. Ajouts seulement, aucune donnée modifiée.
-- Annulation : ALTER TABLE … DROP COLUMN (colonnes ci-dessous).
ALTER TABLE "Household" ADD COLUMN "mergeFrom" TEXT;
ALTER TABLE "Household" ADD COLUMN "mergeChoices" JSONB;
ALTER TABLE "Household" ADD COLUMN "mergeConfirmedBy" TEXT;
ALTER TABLE "Household" ADD COLUMN "mergeToCheck" JSONB;
ALTER TABLE "BankAccount" ADD COLUMN "pastOwnerId" TEXT;
ALTER TABLE "PrivateInvestment" ADD COLUMN "pastOwnerId" TEXT;
ALTER TABLE "Debt" ADD COLUMN "pastOwnerId" TEXT;
ALTER TABLE "DayEntry" ADD COLUMN "pastOwnerId" TEXT;
ALTER TABLE "PlannedItem" ADD COLUMN "pastOwnerId" TEXT;
ALTER TABLE "FixedCost" ADD COLUMN "pastOwnerId" TEXT;
ALTER TABLE "MonthEntry" ADD COLUMN "pastShare" JSONB;
ALTER TABLE "MonthFlow" ADD COLUMN "past" JSONB;
