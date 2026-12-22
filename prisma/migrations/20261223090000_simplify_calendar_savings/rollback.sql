-- Annule 20261223090000_simplify_calendar_savings. ATTENTION : les dépenses datées (DayEntry) sont supprimées ;
-- les totaux mensuels (MonthEntry.amount) restent corrects car ils les incluent déjà.
DROP TABLE IF EXISTS "DayEntry"; DROP TABLE IF EXISTS "FixedCost";
ALTER TABLE "MonthEntry" DROP COLUMN IF EXISTS "undated";
ALTER TABLE "MonthBalance" DROP COLUMN IF EXISTS "accountBalances", DROP COLUMN IF EXISTS "confirmedAt";
ALTER TABLE "MonthFlow" DROP COLUMN IF EXISTS "expectedIncome", DROP COLUMN IF EXISTS "savingsGoal", DROP COLUMN IF EXISTS "startConfirmedAt", DROP COLUMN IF EXISTS "reflection";
ALTER TABLE "Category" DROP COLUMN IF EXISTS "pillar", DROP COLUMN IF EXISTS "archived";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261223090000_simplify_calendar_savings';
