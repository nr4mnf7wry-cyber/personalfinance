-- Annule 20261222090000_flux_goals_salary (les budgets d'origine sont restés dans Category.monthlyBudget).
ALTER TABLE "MonthEntry" DROP COLUMN IF EXISTS "projectId", DROP COLUMN IF EXISTS "projectLineId";
ALTER TABLE "Category" DROP COLUMN IF EXISTS "softLimit", DROP COLUMN IF EXISTS "softLimitOn", DROP COLUMN IF EXISTS "archivedBudget";
DROP TABLE IF EXISTS "SalaryLedger"; DROP TABLE IF EXISTS "MonthFlow"; DROP TABLE IF EXISTS "GoalContribution"; DROP TABLE IF EXISTS "GoalLine";
ALTER TABLE "Goal" DROP COLUMN IF EXISTS "type", DROP COLUMN IF EXISTS "targetMode", DROP COLUMN IF EXISTS "reserveMonths", DROP COLUMN IF EXISTS "period",
  DROP COLUMN IF EXISTS "priority", DROP COLUMN IF EXISTS "fundingSource", DROP COLUMN IF EXISTS "currentMode", DROP COLUMN IF EXISTS "currentAmount",
  DROP COLUMN IF EXISTS "monthlyPlanned", DROP COLUMN IF EXISTS "expectedReturnPct", DROP COLUMN IF EXISTS "status", DROP COLUMN IF EXISTS "linkedCategory",
  DROP COLUMN IF EXISTS "debtId", DROP COLUMN IF EXISTS "closedAt", DROP COLUMN IF EXISTS "closingSummary", DROP COLUMN IF EXISTS "archived";
DELETE FROM "_prisma_migrations" WHERE "migration_name" = '20261222090000_flux_goals_salary';
